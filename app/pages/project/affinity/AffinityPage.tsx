/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { useQuery } from '@tanstack/react-query'
import { getCoreRowModel } from '@tanstack/react-table'
import { useCallback, useMemo } from 'react'
import { Outlet } from 'react-router'

import {
  api,
  queryClient,
  useApiMutation,
  usePrefetchedQuery,
  type AffinityPolicy,
  type AntiAffinityGroup,
} from '@oxide/api'
import { Affinity24Icon } from '@oxide/design-system/icons/react'
import { Badge } from '@oxide/design-system/ui'

import { AffinityDocsPopover, AffinityPolicyHeader } from '~/components/AffinityDocsPopover'
import { HL } from '~/components/HL'
import { antiAffinityGroupList, antiAffinityGroupMemberList } from '~/forms/affinity-util'
import { useProjectSelector } from '~/hooks/use-params'
import { useQuickActions } from '~/hooks/use-quick-actions'
import { confirmDelete } from '~/stores/confirm-delete'
import { addToast } from '~/stores/toast'
import { EmptyCell, SkeletonCell } from '~/table/cells/EmptyCell'
import { makeLinkCell } from '~/table/cells/LinkCell'
import { createColumnHelper } from '~/table/column-helper'
import { useColsWithActions, type MenuAction } from '~/table/columns/action-col'
import { ColWidth, Columns } from '~/table/columns/common'
import { Table } from '~/table/Table'
import { useTable } from '~/table/use-table'
import { CreateLink } from '~/ui/lib/CreateButton'
import { EmptyMessage } from '~/ui/lib/EmptyMessage'
import { PageHeader, PageTitle } from '~/ui/lib/PageHeader'
import { TableActions, TableEmptyBox } from '~/ui/lib/Table'
import { pb } from '~/util/path-builder'

import type { Route } from './+types/AffinityPage'

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { project } = params
  const groups = await queryClient.fetchQuery(antiAffinityGroupList({ project }))
  // Warm the cache for each group's member count in parallel as the route loads,
  // but don't block render on them: the count cells read with useQuery and show a
  // skeleton until their list arrives. This keeps the page responsive no matter
  // how many groups there are.
  for (const { name } of groups.items) {
    queryClient.prefetchQuery(
      antiAffinityGroupMemberList({ antiAffinityGroup: name, project })
    )
  }
  return null
}

const colHelper = createColumnHelper<AntiAffinityGroup>()

export const AffinityGroupPolicyBadge = ({ policy }: { policy: AffinityPolicy }) => {
  const variant = { allow: 'default' as const, fail: 'solid' as const }[policy]
  // prettier-ignore
  return <Badge color="neutral" variant={variant}>{policy}</Badge>
}

const staticCols = [
  colHelper.display({
    header: 'type',
    meta: { width: ColWidth.lg },
    cell: () => <Badge>anti-affinity</Badge>,
  }),
  colHelper.accessor('name', {
    header: 'instances',
    meta: { width: ColWidth.sm },
    cell: (info) => <AffinityGroupMembersCell antiAffinityGroup={info.getValue()} />,
  }),
  colHelper.accessor('policy', {
    meta: { width: ColWidth.sm },
    header: AffinityPolicyHeader,
    cell: (info) => <AffinityGroupPolicyBadge policy={info.getValue()} />,
  }),
  colHelper.accessor('timeCreated', Columns.timeCreated),
]

export default function AffinityPage() {
  const { project } = useProjectSelector()
  const {
    data: { items: antiAffinityGroups },
  } = usePrefetchedQuery(antiAffinityGroupList({ project }))

  const { mutateAsync: deleteGroup } = useApiMutation(api.antiAffinityGroupDelete, {
    onSuccess(_data, variables) {
      queryClient.invalidateEndpoint('antiAffinityGroupList')
      addToast(
        <>
          Anti-affinity group <HL>{variables.path.antiAffinityGroup}</HL> deleted
        </>
      )
    },
  })

  const makeActions = useCallback(
    (antiAffinityGroup: AntiAffinityGroup): MenuAction[] => [
      {
        label: 'Edit',
        to: pb.antiAffinityGroupEdit({
          project,
          antiAffinityGroup: antiAffinityGroup.name,
        }),
      },
      {
        label: 'Delete',
        onActivate: confirmDelete({
          doDelete: () =>
            deleteGroup({
              path: { antiAffinityGroup: antiAffinityGroup.name },
              query: { project },
            }),
          label: antiAffinityGroup.name,
          resourceKind: 'anti-affinity group',
        }),
      },
    ],
    [project, deleteGroup]
  )

  const columns = useColsWithActions(
    useMemo(
      () => [
        colHelper.accessor('name', {
          meta: { width: ColWidth.name },
          cell: makeLinkCell((antiAffinityGroup) =>
            pb.antiAffinityGroup({ project, antiAffinityGroup })
          ),
          id: 'members',
        }),
        ...staticCols,
      ],
      [project]
    ),
    makeActions
  )

  const table = useTable({
    id: 'anti-affinity-groups',
    columns,
    data: antiAffinityGroups,
    getCoreRowModel: getCoreRowModel(),
  })

  useQuickActions(
    () => [
      {
        value: 'New anti-affinity group',
        navGroup: 'Actions',
        action: pb.affinityNew({ project }),
      },
      ...antiAffinityGroups.map((g) => ({
        value: g.name,
        action: pb.antiAffinityGroup({ project, antiAffinityGroup: g.name }),
        navGroup: 'Go to anti-affinity group',
      })),
    ],
    [project, antiAffinityGroups]
  )

  return (
    <>
      <PageHeader>
        <PageTitle icon={<Affinity24Icon />}>Affinity Groups</PageTitle>
        <AffinityDocsPopover />
      </PageHeader>
      <TableActions>
        <CreateLink to={pb.affinityNew({ project })}>New group</CreateLink>
      </TableActions>
      {antiAffinityGroups.length ? (
        <Table table={table} />
      ) : (
        <AntiAffinityGroupEmptyState />
      )}
      <Outlet />
    </>
  )
}

export const AntiAffinityGroupEmptyState = () => (
  <TableEmptyBox>
    <EmptyMessage
      icon={<Affinity24Icon />}
      title="No anti-affinity groups"
      body="Create an anti-affinity group to see it here"
    />
  </TableEmptyBox>
)

export const AffinityGroupMembersCell = ({
  antiAffinityGroup,
}: {
  antiAffinityGroup: string
}) => {
  const { project } = useProjectSelector()
  // Not usePrefetchedQuery: the loader prefetches these member lists without
  // awaiting them, so they may not be in cache at render time. useQuery lets us
  // show a skeleton instead of tripping the prefetch invariant.
  const { data: members } = useQuery(
    antiAffinityGroupMemberList({ antiAffinityGroup, project })
  )
  if (!members) return <SkeletonCell />
  if (!members.items.length) return <EmptyCell />
  return <>{members.items.length}</>
}
