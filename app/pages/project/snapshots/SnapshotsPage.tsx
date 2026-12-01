/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { useCallback, useMemo, useState } from 'react'
import { Outlet, useNavigate } from 'react-router'

import {
  api,
  getListQFn,
  q,
  queryClient,
  useApiMutation,
  type Disk,
  type Snapshot,
} from '@oxide/api'
import { Snapshots16Icon, Snapshots24Icon } from '@oxide/design-system/icons/react'

import { DocsPopover } from '~/components/DocsPopover'
import { SnapshotStateBadge } from '~/components/StateBadge'
import { makeCrumb } from '~/hooks/use-crumbs'
import { getProjectSelector, useProjectSelector } from '~/hooks/use-params'
import { useQuickActions } from '~/hooks/use-quick-actions'
import { DiskDetailSideModal } from '~/pages/project/disks/DiskDetailSideModal'
import { confirmDelete } from '~/stores/confirm-delete'
import { DiskNameFromId, sourceDiskQ } from '~/table/cells/SourceNameCell'
import { createColumnHelper } from '~/table/column-helper'
import { useColsWithActions, type MenuAction } from '~/table/columns/action-col'
import { ColWidth, Columns } from '~/table/columns/common'
import { useQueryTable } from '~/table/QueryTable'
import { CreateLink } from '~/ui/lib/CreateButton'
import { EmptyMessage } from '~/ui/lib/EmptyMessage'
import { PageHeader, PageTitle } from '~/ui/lib/PageHeader'
import { TableActions } from '~/ui/lib/Table'
import { docLinks } from '~/util/links'
import { pb } from '~/util/path-builder'

import type { Route } from './+types/SnapshotsPage'

const EmptyState = () => (
  <EmptyMessage
    icon={<Snapshots24Icon />}
    title="No snapshots"
    body="Create a snapshot to see it here"
    buttonText="New snapshot"
    buttonTo={pb.snapshotsNew(useProjectSelector())}
  />
)

const snapshotList = (project: string) =>
  getListQFn(api.snapshotList, { query: { project } })

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { project } = params
  await Promise.all([
    queryClient.prefetchQuery(snapshotList(project).optionsFn()),

    // Fetch disks and preload into RQ cache so fetches by ID in DiskNameFromId
    // can be mostly instant yet gracefully fall back to fetching individually
    // if we don't fetch them all here. This has to be the *ErrorsAllowed
    // version of setQueryData because the disk fetchs are also the errors
    // allowed version. If we use regular setQueryData, nothing blows up; the
    // data is just never found in the cache. Note that the disks that error
    // (delete disks) are not prefetched here because they are (obviously) not
    // in the disk list response.
    queryClient
      .fetchQuery(q(api.diskList, { query: { project, limit: 200 } }))
      .then((disks) => {
        for (const disk of disks.items) {
          queryClient.setQueryData(sourceDiskQ(disk.id).queryKey, {
            type: 'success',
            data: disk,
          })
        }
      }),
  ])
  return null
}

export const handle = makeCrumb('Snapshots', (p) => pb.snapshots(getProjectSelector(p)))

const colHelper = createColumnHelper<Snapshot>()

export default function SnapshotsPage() {
  const { project } = useProjectSelector()
  const navigate = useNavigate()
  const [selectedDisk, setSelectedDisk] = useState<Disk | null>(null)

  const staticCols = useMemo(
    () => [
      colHelper.accessor('name', { meta: { width: ColWidth.name } }),
      colHelper.accessor('diskId', {
        header: 'disk',
        cell: (info) => (
          <DiskNameFromId diskId={info.getValue()} onClick={setSelectedDisk} />
        ),
        meta: { width: ColWidth.lg },
      }),
      colHelper.accessor('state', {
        cell: (info) => <SnapshotStateBadge state={info.getValue()} />,
        // fits the widest badge, `creating` with its spinner
        meta: { width: 144 },
      }),
      colHelper.accessor('size', Columns.size),
      colHelper.accessor('timeCreated', Columns.timeCreated),
      colHelper.accessor('description', Columns.description),
    ],
    [setSelectedDisk]
  )

  const { mutateAsync: deleteSnapshot } = useApiMutation(api.snapshotDelete, {
    onSuccess() {
      queryClient.invalidateEndpoint('snapshotList')
      queryClient.invalidateEndpoint('snapshotView')
    },
  })

  const makeActions = useCallback(
    (snapshot: Snapshot): MenuAction[] => [
      {
        label: 'Create image',
        onActivate() {
          navigate(pb.snapshotImagesNew({ project, snapshot: snapshot.name }))
        },
      },
      {
        label: 'Delete',
        onActivate: confirmDelete({
          doDelete: () =>
            deleteSnapshot({
              path: { snapshot: snapshot.name },
              query: { project },
            }),
          label: snapshot.name,
          resourceKind: 'snapshot',
        }),
      },
    ],
    [deleteSnapshot, navigate, project]
  )
  const columns = useColsWithActions(staticCols, makeActions)
  const { table } = useQueryTable({
    id: 'snapshots',
    query: snapshotList(project),
    columns,
    emptyState: <EmptyState />,
  })

  useQuickActions(
    () => [
      {
        value: 'New snapshot',
        navGroup: 'Actions',
        action: pb.snapshotsNew({ project }),
      },
    ],
    [project]
  )

  return (
    <>
      <PageHeader>
        <PageTitle icon={<Snapshots24Icon />}>Snapshots</PageTitle>
        <DocsPopover
          heading="snapshots"
          icon={<Snapshots16Icon />}
          summary="A snapshot is a lightweight point-in-time copy of a disk that can be used to create an image."
          links={[docLinks.snapshots]}
        />
      </PageHeader>
      <TableActions>
        <CreateLink to={pb.snapshotsNew({ project })}>New snapshot</CreateLink>
      </TableActions>
      {table}
      <Outlet />
      {selectedDisk && (
        <DiskDetailSideModal
          disk={selectedDisk}
          onDismiss={() => setSelectedDisk(null)}
          animate
        />
      )}
    </>
  )
}
