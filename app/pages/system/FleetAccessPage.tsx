/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { createColumnHelper, getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { match } from 'ts-pattern'

import {
  api,
  byGroupThenName,
  deleteRole,
  getEffectiveRole,
  namesById,
  q,
  queryClient,
  useApiMutation,
  usePrefetchedQuery,
  type FleetRole,
  type IdentityType,
  type Policy,
} from '@oxide/api'
import { Access16Icon, Access24Icon } from '@oxide/design-system/icons/react'
import { Badge } from '@oxide/design-system/ui'

import { roleActions } from '~/components/access/role-actions'
import { DocsPopover } from '~/components/DocsPopover'
import { RoleBadge } from '~/components/RoleBadge'
import {
  FleetAccessAddUserSideModal,
  FleetAccessEditUserSideModal,
} from '~/forms/fleet-access'
import { useCurrentUser } from '~/hooks/use-current-user'
import { useQuickActions } from '~/hooks/use-quick-actions'
import { addToast } from '~/stores/toast'
import { getActionsCol } from '~/table/columns/action-col'
import { Table } from '~/table/Table'
import { CreateButton } from '~/ui/lib/CreateButton'
import { EmptyMessage } from '~/ui/lib/EmptyMessage'
import { PageHeader, PageTitle } from '~/ui/lib/PageHeader'
import { TableActions, TableEmptyBox } from '~/ui/lib/Table'
import { TipIcon } from '~/ui/lib/TipIcon'
import { identityTypeLabel, roleColor } from '~/util/access'
import { groupBy } from '~/util/array'
import { ALL_ISH } from '~/util/consts'
import { docLinks } from '~/util/links'
import { pb } from '~/util/path-builder'

// It should be impossible to see this empty state because if you can see this
// view at all, it means you're at least a fleet viewer.
const EmptyState = ({ onClick }: { onClick: () => void }) => (
  <TableEmptyBox>
    <EmptyMessage
      icon={<Access24Icon />}
      title="No fleet roles assigned"
      body="Give permission to view, edit, or administer this fleet."
      buttonText="Add user or group"
      onClick={onClick}
    />
  </TableEmptyBox>
)

const systemPolicyView = q(api.systemPolicyView, {})
const userList = q(api.userList, { query: { limit: ALL_ISH } })
const groupList = q(api.groupList, { query: { limit: ALL_ISH } })
const siloList = q(api.siloList, { query: { limit: ALL_ISH } })

export async function clientLoader() {
  await Promise.all([
    queryClient.prefetchQuery(systemPolicyView),
    // used to resolve user names
    queryClient.prefetchQuery(userList),
    queryClient.prefetchQuery(groupList),
    queryClient.prefetchQuery(siloList),
  ])
  return null
}

export const handle = { crumb: 'Fleet Access' }

type AssignmentRow = {
  kind: 'assignment'
  id: string
  identityType: IdentityType
  name: string
  fleetRole: FleetRole
}

type MappingRow = {
  kind: 'mapping'
  siloName: string
  siloRole: string
  fleetRole: FleetRole
}

type AccessRow = AssignmentRow | MappingRow

const colHelper = createColumnHelper<AccessRow>()

/**
 * Whether the current user has a fleet admin assignment other than the one for
 * `identityId`. Isn't aware of fleet admin permission coming from a silo's
 * mapped_fleet_roles, so it can return false for a user who would actually
 * keep access, but I would rather err on the side of caution.
 */
const keepsFleetAdmin = (
  identityId: string,
  myIds: Set<string>,
  fleetPolicy: Policy<FleetRole>
) =>
  fleetPolicy.roleAssignments.some(
    (ra) =>
      ra.identityId !== identityId && ra.roleName === 'admin' && myIds.has(ra.identityId)
  )

export default function FleetAccessPage() {
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [editingUserRow, setEditingUserRow] = useState<AssignmentRow | null>(null)

  const navigate = useNavigate()
  const { me, myGroups } = useCurrentUser()
  // IDs that can give the current user a fleet role: their own and their groups'
  const myIds = useMemo(
    () => new Set([me.id, ...myGroups.items.map((g) => g.id)]),
    [me, myGroups]
  )
  const { data: fleetPolicy } = usePrefetchedQuery(systemPolicyView)
  const { data: users } = usePrefetchedQuery(userList)
  const { data: groups } = usePrefetchedQuery(groupList)
  const { data: silos } = usePrefetchedQuery(siloList)

  const rows: AccessRow[] = useMemo(() => {
    // A user might not appear here if they're not in the current user's silo
    // (can happen for cross-silo fleet assignments), so fall back to the raw ID.
    // The name column detects the fallback and shows an explanatory tooltip.
    const nameById = namesById(users.items, groups.items)

    const assignmentRows: AssignmentRow[] = groupBy(
      fleetPolicy.roleAssignments,
      (ra) => ra.identityId
    )
      .map(([userId, assignments]) => {
        const { identityType } = assignments[0]
        // non-null: assignments is non-empty (groupBy only creates groups for existing items)
        // getEffectiveRole needed because API allows multiple fleet role assignments for the same user, even though that's probably rare
        const fleetRole = getEffectiveRole(assignments.map((a) => a.roleName))!
        return {
          kind: 'assignment' as const,
          id: userId,
          identityType,
          name: nameById.get(userId) ?? userId,
          fleetRole,
        }
      })
      .sort(byGroupThenName)

    const mappingRows: MappingRow[] = silos.items
      .filter((s) => Object.keys(s.mappedFleetRoles).length > 0)
      .flatMap((silo) =>
        Object.entries(silo.mappedFleetRoles).flatMap(([siloRole, fleetRoles]) =>
          fleetRoles.map((fleetRole) => ({
            kind: 'mapping' as const,
            siloName: silo.name,
            siloRole,
            fleetRole,
          }))
        )
      )

    return [...assignmentRows, ...mappingRows]
  }, [fleetPolicy, users, groups, silos])

  const { mutateAsync: updatePolicy } = useApiMutation(api.systemPolicyUpdate, {
    onSuccess: () => {
      queryClient.invalidateEndpoint('systemPolicyView')
      addToast({ content: 'Role removed' })
    },
  })

  const columns = useMemo(
    () => [
      colHelper.display({
        id: 'name',
        header: 'Name',
        cell: (info) =>
          match(info.row.original)
            .with({ kind: 'assignment' }, (row) =>
              row.name === row.id ? (
                <span className="flex items-center gap-1">
                  {row.id}
                  <TipIcon>
                    Can't resolve name because{' '}
                    {row.identityType === 'silo_user' ? 'user' : 'group'} is not in your
                    silo
                  </TipIcon>
                </span>
              ) : (
                row.name
              )
            )
            .with({ kind: 'mapping' }, (row) => (
              <span className="flex items-center gap-1.5">
                Any{' '}
                <Badge color={roleColor[row.siloRole as FleetRole] || 'default'}>
                  silo.{row.siloRole}
                </Badge>{' '}
                in{' '}
                <Link
                  className="link-with-underline"
                  to={pb.siloFleetRoles({ silo: row.siloName })}
                >
                  {row.siloName}
                </Link>
              </span>
            ))
            .exhaustive(),
      }),
      colHelper.display({
        id: 'type',
        header: 'Type',
        cell: (info) =>
          match(info.row.original)
            .with({ kind: 'assignment' }, (row) => identityTypeLabel[row.identityType])
            .with({ kind: 'mapping' }, () => (
              <span className="flex items-center">
                Role mapping
                <TipIcon className="ml-1.5">
                  <code>mapped_fleet_roles</code> on the silo grants fleet roles to users
                  with certain silo roles
                </TipIcon>
              </span>
            ))
            .exhaustive(),
      }),
      colHelper.accessor('fleetRole', {
        header: 'Fleet role',
        cell: (info) => {
          const role = info.getValue()
          return <RoleBadge scope="fleet" roleName={role} />
        },
      }),
      getActionsCol((row: AccessRow) =>
        match(row)
          .with({ kind: 'mapping' }, (row) => [
            {
              label: 'View silo',
              onActivate: () => navigate(pb.siloFleetRoles({ silo: row.siloName })),
            },
          ])
          .with({ kind: 'assignment' }, (row) => {
            // Fleet admin can come from a silo's mapped_fleet_roles, which the
            // client can't cheaply determine, so leave actions enabled and let
            // the API reject unauthorized changes
            const actions = roleActions('fleet', true)
            return [
              actions.change(() => setEditingUserRow(row)),
              actions.remove({
                name: row.name,
                directRole: row.fleetRole,
                isSelf: myIds.has(row.id),
                keepsEditAccess: keepsFleetAdmin(row.id, myIds, fleetPolicy),
                doRemove: () => updatePolicy({ body: deleteRole(row.id, fleetPolicy) }),
              }),
            ]
          })
          .exhaustive()
      ),
    ],
    [fleetPolicy, updatePolicy, myIds, navigate]
  )

  useQuickActions(
    () => [
      {
        value: 'Add user or group',
        navGroup: 'Actions',
        action: () => setAddModalOpen(true),
      },
    ],
    []
  )

  const tableInstance = useReactTable({
    columns,
    data: rows,
    getCoreRowModel: getCoreRowModel(),
  })

  return (
    <>
      <PageHeader>
        <PageTitle icon={<Access24Icon />}>Fleet Access</PageTitle>
        <DocsPopover
          heading="access"
          icon={<Access16Icon />}
          summary="Roles determine who can view, edit, or administer this fleet."
          links={[docLinks.keyConceptsIam, docLinks.access, docLinks.fleetRoleMappings]}
        />
      </PageHeader>

      <TableActions>
        <CreateButton onClick={() => setAddModalOpen(true)}>Add user or group</CreateButton>
      </TableActions>
      {addModalOpen && (
        <FleetAccessAddUserSideModal
          onDismiss={() => setAddModalOpen(false)}
          policy={fleetPolicy}
        />
      )}
      {editingUserRow && (
        <FleetAccessEditUserSideModal
          onDismiss={() => setEditingUserRow(null)}
          policy={fleetPolicy}
          name={editingUserRow.name}
          identityId={editingUserRow.id}
          identityType={editingUserRow.identityType}
          defaultValues={{ roleName: editingUserRow.fleetRole }}
          isMemberOfGroup={
            editingUserRow.identityType === 'silo_group' && myIds.has(editingUserRow.id)
          }
          keepsEditAccess={keepsFleetAdmin(editingUserRow.id, myIds, fleetPolicy)}
        />
      )}
      {rows.length === 0 ? (
        <EmptyState onClick={() => setAddModalOpen(true)} />
      ) : (
        <Table table={tableInstance} />
      )}
    </>
  )
}
