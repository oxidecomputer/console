/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { queryOptions, useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { match } from 'ts-pattern'

import { api, q, queryClient, usePrefetchedQuery, type Certificate } from '@oxide/api'
import { Key16Icon } from '@oxide/design-system/icons/react'
import { Badge } from '@oxide/design-system/ui'

import { ReadOnlySideModalForm } from '~/components/form/ReadOnlySideModalForm'
import { titleCrumb } from '~/hooks/use-crumbs'
import { siloCertsQuery } from '~/pages/system/silos/silo-certs-data'
import { CopyToClipboard } from '~/ui/lib/CopyToClipboard'
import { DateTime } from '~/ui/lib/DateTime'
import { FieldLabel } from '~/ui/lib/FieldLabel'
import { Message } from '~/ui/lib/Message'
import { PropertiesTable } from '~/ui/lib/PropertiesTable'
import { ResourceLabel } from '~/ui/lib/SideModal'
import { Truncate } from '~/ui/lib/Truncate'
import { parseCertChain, type ParsedCert } from '~/util/certificate'
import { pb } from '~/util/path-builder'

import type { Route } from './+types/silo-certificate-view'

const certView = (silo: string, certificate: string) =>
  q(api.siloCertificateView, { path: { certificate }, query: { silo } })

const certChain = (cert: Certificate) =>
  queryOptions({
    queryKey: ['parseCertChain', cert.id, cert.timeModified],
    queryFn: () => parseCertChain(cert.cert),
    // the key changes whenever the cert does, so the result never goes stale
    staleTime: Infinity,
  })

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { silo, certificate } = params
  // Same query as the parent tab's loader, so this shares its request. When
  // the user can't list certs, the tab shows a permission message in place of
  // this modal, so skip the cert fetch, which would 403 into the error boundary.
  const certs = await queryClient.fetchQuery(siloCertsQuery(silo))
  await match(certs)
    .with({ type: 'error' }, () => null)
    .with({ type: 'success' }, async () => {
      const cert = await queryClient.fetchQuery(certView(silo, certificate))
      // Parsing is async (WebCrypto fingerprinting). Prefetch here so the parsed
      // fields are in the modal's first render instead of causing a layout shift.
      await queryClient.prefetchQuery(certChain(cert))
    })
    .exhaustive()
  return null
}

export const handle = titleCrumb('Certificate')

export default function SiloCertificateView({ params }: Route.ComponentProps) {
  const { silo, certificate } = params
  const navigate = useNavigate()
  const { data: cert } = usePrefetchedQuery(certView(silo, certificate))

  const { data: chain, isPending } = useQuery(certChain(cert))
  const leaf = chain?.[0]

  return (
    <ReadOnlySideModalForm
      title="Certificate details"
      onDismiss={() => navigate(pb.siloCertificates({ silo }))}
      subtitle={
        <ResourceLabel>
          <Key16Icon /> {cert.name}
        </ResourceLabel>
      }
    >
      <PropertiesTable>
        <PropertiesTable.DescriptionRow description={cert.description} />
        <PropertiesTable.ResourceRows resource={cert} />
      </PropertiesTable>

      {/* chain is null when parsing failed, undefined while pending */}
      {!isPending && !leaf && (
        <Message
          variant="notice"
          title="Couldn't parse certificate"
          content="Expected one or more X.509 certificates in PEM format."
        />
      )}
      {leaf && <LeafProperties leaf={leaf} />}
      {chain && chain.length > 1 && <ChainList chain={chain} />}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <FieldLabel id="cert-pem-label">PEM</FieldLabel>
          <CopyToClipboard text={cert.cert} />
        </div>
        <pre
          aria-labelledby="cert-pem-label"
          className="text-mono-sm text-raise bg-raise border-secondary max-h-80 overflow-auto rounded-md border p-3 normal-case!"
        >
          {cert.cert.trim()}
        </pre>
      </div>
    </ReadOnlySideModalForm>
  )
}

function LeafProperties({ leaf }: { leaf: ParsedCert }) {
  const expired = leaf.notAfter < new Date()
  return (
    <PropertiesTable>
      <PropertiesTable.ListRow label="Domains" items={leaf.domains} />
      <PropertiesTable.Row label="Issuer">
        <span className="flex min-w-0 items-center gap-2">
          <Truncate text={leaf.issuer} />
          {leaf.selfSigned && <Badge color="neutral">Self-signed</Badge>}
        </span>
      </PropertiesTable.Row>
      <PropertiesTable.Row label="Valid from">
        <DateTime date={leaf.notBefore} />
      </PropertiesTable.Row>
      <PropertiesTable.Row label="Expires">
        <span className="flex items-center gap-2">
          <DateTime date={leaf.notAfter} />
          {expired && <Badge color="destructive">Expired</Badge>}
        </span>
      </PropertiesTable.Row>
      <PropertiesTable.Row label="Key">{leaf.keyAlgorithm}</PropertiesTable.Row>
      <PropertiesTable.Row label="Serial">
        <Truncate text={leaf.serialNumber} position="middle" hasCopyButton />
      </PropertiesTable.Row>
      <PropertiesTable.Row label="SHA-256">
        <Truncate text={leaf.sha256Fingerprint} position="middle" hasCopyButton />
      </PropertiesTable.Row>
    </PropertiesTable>
  )
}

function chainLabel(i: number, length: number, selfSigned: boolean) {
  if (i === 0) return 'Leaf'
  // only call the last cert a root if it's actually self-signed; chains often
  // stop at an intermediate and leave the root to the client's trust store
  if (i === length - 1 && selfSigned) return 'Root'
  return `Intermediate ${i}`
}

function ChainList({ chain }: { chain: ParsedCert[] }) {
  return (
    <div>
      <FieldLabel id="cert-chain-label" className="mb-2">
        Chain ({chain.length} certificates)
      </FieldLabel>
      <ol
        aria-labelledby="cert-chain-label"
        className="text-sans-md space-y-2 wrap-anywhere"
      >
        {chain.map((c, i) => (
          // a chain can repeat a cert, so fingerprints aren't unique
          <li key={i}>
            <div className="text-raise">
              {chainLabel(i, chain.length, c.selfSigned)}: {c.subject}
            </div>
            <div className="text-secondary">Issued by {c.issuer}</div>
          </li>
        ))}
      </ol>
    </div>
  )
}
