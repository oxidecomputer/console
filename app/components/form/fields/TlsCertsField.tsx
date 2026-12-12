/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { skipToken, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useController, useForm, useWatch, type Control } from 'react-hook-form'
import type { Merge } from 'type-fest'

import type { CertificateCreate } from '@oxide/api'

import { getDelegatedDomain } from '~/forms/idp/util'
import type { SiloCreateFormValues } from '~/forms/silo-create'
import { Button } from '~/ui/lib/Button'
import { FieldLabel } from '~/ui/lib/FieldLabel'
import { Message, MessageLink } from '~/ui/lib/Message'
import { MiniTable } from '~/ui/lib/MiniTable'
import { Modal } from '~/ui/lib/Modal'
import { matchesDomain, parseCertificate, type CertInfo } from '~/util/certificate'
import { docLinks } from '~/util/links'

import { DescriptionField } from './DescriptionField'
import { ErrorMessage } from './ErrorMessage'
import { FileField } from './FileField'
import { NameField } from './NameField'

const tlsCertTableColumns = [
  { header: 'Name', text: (item: CertificateCreate) => item.name },
]

export function TlsCertsField({
  control,
  siloName,
}: {
  control: Control<SiloCreateFormValues>
  siloName: string
}) {
  const [showAddCert, setShowAddCert] = useState(false)

  const {
    field: { value: items, onChange, ref },
    fieldState: { error },
  } = useController({
    control,
    name: 'tlsCertificates',
    rules: {
      // docs recommend validate over required for array-valued field
      // https://react-hook-form.com/docs/useform/register
      validate: (certs) =>
        certs.length < 1 ? 'At least one certificate is required' : undefined,
    },
  })

  return (
    <>
      <div className="max-w-lg">
        <FieldLabel id="tls-certificates-label" className="mb-3">
          TLS Certificates
        </FieldLabel>
        <MiniTable
          className="mb-4"
          ariaLabel="TLS Certificates"
          items={items}
          columns={tlsCertTableColumns}
          rowKey={(item) => item.name}
          onRemoveItem={(item) => onChange(items.filter((i) => i.name !== item.name))}
          removeLabel={(item) => `remove cert ${item.name}`}
        />

        {/* ref on button element allows scrollTo to work when the form has a "missing TLS cert" error */}
        <Button size="sm" onClick={() => setShowAddCert(true)} ref={ref}>
          Add TLS certificate
        </Button>
        <ErrorMessage error={error} label="TLS certificate" />
      </div>

      {showAddCert && (
        <AddCertModal
          onDismiss={() => setShowAddCert(false)}
          onSubmit={async ({ name, description, service, cert, key }) => {
            const certCreate: CertificateCreate = {
              name,
              description,
              service,
              // cert and key are required fields. they will always be present if we get here
              cert: await cert!.text(),
              key: await key!.text(),
            }
            onChange([...items, certCreate])
            setShowAddCert(false)
          }}
          allNames={items.map((item) => item.name)}
          siloName={siloName}
        />
      )}
    </>
  )
}

export type CertFormValues = Merge<
  CertificateCreate,
  { key: File | null; cert: File | null } // swap strings for Files
>

export const certDefaultValues: CertFormValues = {
  description: '',
  name: '',
  service: 'external_api',
  key: null,
  cert: null,
}

type AddCertModalProps = {
  onDismiss: () => void
  onSubmit: (values: CertFormValues) => void
  allNames: string[]
  siloName: string
}

const AddCertModal = ({ onDismiss, onSubmit, allNames, siloName }: AddCertModalProps) => {
  const { control, handleSubmit } = useForm<CertFormValues>({
    defaultValues: certDefaultValues,
  })

  return (
    <Modal isOpen onDismiss={onDismiss} title="Add TLS certificate">
      <Modal.Body>
        <form autoComplete="off" onSubmit={handleSubmit(onSubmit)}>
          <Modal.Section>
            <CertFields control={control} allNames={allNames} siloName={siloName} />
          </Modal.Section>
        </form>
      </Modal.Body>
      <Modal.Footer
        onDismiss={onDismiss}
        onAction={handleSubmit(onSubmit)}
        actionText="Add Certificate"
      />
    </Modal>
  )
}

/** Shared by the silo create form's cert modal and the silo cert create form */
export function CertFields({
  control,
  allNames,
  siloName,
}: {
  control: Control<CertFormValues>
  /** Names to reject as duplicates. Omit when the API checks uniqueness on submit. */
  allNames?: string[]
  siloName: string
}) {
  const file = useWatch({ control, name: 'cert' })

  const { data: parsedCert } = useQuery({
    queryKey: ['validateCert', ...(file ? [file.name, file.size, file.lastModified] : [])],
    queryFn: file ? () => file.text().then(parseCertificate) : skipToken,
  })

  return (
    <>
      <NameField
        name="name"
        control={control}
        validate={(name) =>
          allNames?.includes(name)
            ? 'A certificate with this name already exists'
            : undefined
        }
      />
      <DescriptionField name="description" control={control} />
      <FileField id="cert-input" name="cert" label="Cert" required control={control} />
      <CertDomainNotice
        cert={parsedCert}
        siloName={siloName}
        domain={getDelegatedDomain(window.location)}
      />
      <FileField id="key-input" name="key" label="Key" required control={control} />
    </>
  )
}

const SiloCertsDocsLink = () => (
  <div>
    Learn more about{' '}
    <MessageLink href={docLinks.siloCertificates.href} icon>
      silo certs
    </MessageLink>
  </div>
)

function CertDomainNotice({
  cert,
  siloName,
  domain,
}: {
  /** undefined until a file is chosen, null if it didn't parse */
  cert: CertInfo | null | undefined
  siloName: string
  domain: string
}) {
  if (cert === undefined) return null

  if (cert === null) {
    return (
      <Message
        variant="info"
        title="Couldn't parse certificate"
        content={
          <div className="flex flex-col space-y-2">
            <div>Expected an X.509 certificate in PEM format.</div>
            <SiloCertsDocsLink />
          </div>
        }
      />
    )
  }

  const expired = cert.notAfter < new Date()

  const expectedDomain = siloName ? `${siloName}.sys.${domain}` : null
  const mismatched =
    expectedDomain !== null &&
    cert.domains.length > 0 &&
    !cert.domains.some((d) => matchesDomain(d, expectedDomain))

  if (!expired && !mismatched) return null

  return (
    <div className="flex flex-col space-y-2">
      {expired && (
        <Message
          variant="notice"
          title="Certificate expired"
          content={
            <div className="flex flex-col space-y-2">
              <div>Expired on {cert.notAfter.toLocaleDateString()}.</div>
              <SiloCertsDocsLink />
            </div>
          }
        />
      )}
      {mismatched && expectedDomain && (
        <Message
          variant="info"
          title="Certificate domain mismatch"
          content={
            <div className="flex flex-col space-y-2">
              Expected to match {expectedDomain} <br />
              <div>
                Found:
                <ul className="ml-4 list-disc">
                  {cert.domains.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
              <SiloCertsDocsLink />
            </div>
          }
        />
      )}
    </div>
  )
}
