/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { createColumnHelper, getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { useCallback, useMemo } from 'react'
import { Outlet } from 'react-router'

import {
  api,
  q,
  queryClient,
  useApiMutation,
  usePrefetchedQuery,
  type Certificate,
} from '@oxide/api'
import { Key24Icon } from '@oxide/design-system/icons/react'
import { Badge } from '@oxide/design-system/ui'

import { HL } from '~/components/HL'
import { ListPlusCell } from '~/components/ListPlusCell'
import { makeCrumb } from '~/hooks/use-crumbs'
import { getSiloSelector, useSiloSelector } from '~/hooks/use-params'
import { useQuickActions } from '~/hooks/use-quick-actions'
import { confirmDelete } from '~/stores/confirm-delete'
import { addToast } from '~/stores/toast'
import { makeLinkCell } from '~/table/cells/LinkCell'
import { useColsWithActions, type MenuAction } from '~/table/columns/action-col'
import { Columns } from '~/table/columns/common'
import { Table } from '~/table/Table'
import { CreateLink } from '~/ui/lib/CreateButton'
import { DateTime } from '~/ui/lib/DateTime'
import { EmptyMessage } from '~/ui/lib/EmptyMessage'
import { Message } from '~/ui/lib/Message'
import { TableEmptyBox } from '~/ui/lib/Table'
import { parseCertificate, type CertInfo } from '~/util/certificate'
import { ALL_ISH } from '~/util/consts'
import { pb } from '~/util/path-builder'

import type { Route } from './+types/SiloCertificatesTab'

// A silo has a handful of certs at most, so fetch all of them: the delete
// confirm needs the count.
const siloCertsQuery = (silo: string) =>
  q(api.siloCertificateList, { query: { silo, limit: ALL_ISH } })

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { silo } = params
  await queryClient.fetchQuery(siloCertsQuery(silo))
  return null
}

export const handle = makeCrumb('Certificates', (params) =>
  pb.siloCertificates(getSiloSelector(params))
)

// The API only returns the PEM, so pull domains and expiry out client-side
type CertRow = Certificate & { parsed: CertInfo | null }

function ExpiresCell({ parsed }: { parsed: CertInfo | null }) {
  if (!parsed) return <Badge color="neutral">Unknown</Badge>
  return (
    <div className="flex items-center gap-2">
      <DateTime date={parsed.notAfter} />
      {parsed.notAfter < new Date() && <Badge color="destructive">Expired</Badge>}
    </div>
  )
}

const colHelper = createColumnHelper<CertRow>()
const makeStaticCols = (silo: string) => [
  colHelper.accessor('name', {
    cell: makeLinkCell((certificate) => pb.siloCertificate({ silo, certificate })),
  }),
  colHelper.accessor('description', Columns.description),
  colHelper.accessor('parsed', {
    id: 'domains',
    header: 'Domains',
    cell: (info) => (
      <ListPlusCell tooltipTitle="Other domains">
        {info.getValue()?.domains.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </ListPlusCell>
    ),
  }),
  colHelper.accessor('parsed', {
    id: 'expires',
    header: 'Expires',
    cell: (info) => <ExpiresCell parsed={info.getValue()} />,
  }),
  colHelper.accessor('timeCreated', Columns.timeCreated),
]

export default function SiloCertificatesTab() {
  const { silo } = useSiloSelector()
  const { data: certs } = usePrefetchedQuery(siloCertsQuery(silo))

  useQuickActions(
    () => [
      {
        value: 'Add certificate',
        navGroup: 'Actions',
        action: pb.siloCertificatesNew({ silo }),
      },
    ],
    [silo]
  )

  return (
    <>
      <div className="mb-3 flex justify-end">
        <CreateLink to={pb.siloCertificatesNew({ silo })}>Add certificate</CreateLink>
      </div>
      <CertsTable silo={silo} certs={certs.items} />
      <Outlet />
    </>
  )
}

function CertsTable({ silo, certs }: { silo: string; certs: Certificate[] }) {
  const isLastCert = certs.length === 1

  const { mutateAsync: deleteCert } = useApiMutation(api.siloCertificateDelete, {
    onSuccess(_data, variables) {
      queryClient.invalidateEndpoint('siloCertificateList')
      queryClient.invalidateEndpoint('siloCertificateView')
      addToast(
        <>
          Certificate <HL>{variables.path.certificate}</HL> deleted
        </>
      )
    },
  })

  const makeActions = useCallback(
    (cert: CertRow): MenuAction[] => [
      {
        label: 'Delete',
        onActivate: confirmDelete({
          doDelete: () => deleteCert({ path: { certificate: cert.name }, query: { silo } }),
          label: cert.name,
          resourceKind: 'certificate',
          // Nexus allows deleting a silo's last cert, which breaks TLS for the
          // silo. Drop this warning once the API prevents it.
          // https://github.com/oxidecomputer/omicron/issues/11272
          // TODO: like the user and group delete discussed in the users and
          // groups PR, deleting the last cert probably wants a typed
          // confirmation (enter the cert or silo name) rather than a plain
          // confirm button.
          extraContent: isLastCert ? (
            <Message
              variant="notice"
              title="Last certificate"
              content="This is the only certificate for this silo. Without it, the silo will not be reachable over HTTPS."
            />
          ) : undefined,
        }),
      },
    ],
    [deleteCert, isLastCert, silo]
  )

  // parse each PEM once per list response rather than once per cell render
  const rows = useMemo(
    () => certs.map((cert) => ({ ...cert, parsed: parseCertificate(cert.cert) })),
    [certs]
  )
  const staticCols = useMemo(() => makeStaticCols(silo), [silo])
  const columns = useColsWithActions(staticCols, makeActions)
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    // the default index ID would point a row's actions at another cert after a delete
    getRowId: (cert) => cert.id,
  })

  if (certs.length === 0) {
    return (
      <TableEmptyBox>
        <EmptyMessage
          icon={<Key24Icon />}
          title="No certificates"
          body="Add a TLS certificate to see it here"
          buttonText="Add certificate"
          buttonTo={pb.siloCertificatesNew({ silo })}
        />
      </TableEmptyBox>
    )
  }

  return <Table table={table} />
}
