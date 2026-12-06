/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { useCallback, useMemo } from 'react'
import { Outlet } from 'react-router'

import { api, getListQFn, queryClient, useApiMutation, type VpcSubnet } from '@oxide/api'

import { makeCrumb } from '~/hooks/use-crumbs'
import { getVpcSelector, useVpcSelector } from '~/hooks/use-params'
import { useQuickActions } from '~/hooks/use-quick-actions'
import { confirmDelete } from '~/stores/confirm-delete'
import { addToast } from '~/stores/toast'
import { makeLinkCell } from '~/table/cells/LinkCell'
import { RouterLinkCell } from '~/table/cells/RouterLinkCell'
import { TwoLineCell } from '~/table/cells/TwoLineCell'
import { createColumnHelper } from '~/table/column-helper'
import { getActionsCol, type MenuAction } from '~/table/columns/action-col'
import { ColWidth, Columns } from '~/table/columns/common'
import { useQueryTable } from '~/table/QueryTable'
import { CreateLink } from '~/ui/lib/CreateButton'
import { EmptyMessage } from '~/ui/lib/EmptyMessage'
import { pb } from '~/util/path-builder'
import type * as PP from '~/util/path-params'

import type { Route } from './+types/VpcSubnetsTab'

const colHelper = createColumnHelper<VpcSubnet>()

const subnetList = (params: PP.Vpc) => getListQFn(api.vpcSubnetList, { query: params })

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { project, vpc } = params
  await queryClient.prefetchQuery(subnetList({ project, vpc }).optionsFn())
  return null
}

export const handle = makeCrumb('VPC Subnets', (p) => pb.vpcSubnets(getVpcSelector(p)))

export default function VpcSubnetsTab() {
  const vpcSelector = useVpcSelector()

  const { mutateAsync: deleteSubnet } = useApiMutation(api.vpcSubnetDelete, {
    onSuccess() {
      queryClient.invalidateEndpoint('vpcSubnetList')
      // We only have the ID, so will show a generic confirmation message
      addToast({ content: 'VPC subnet deleted' })
    },
  })

  const makeActions = useCallback(
    (subnet: VpcSubnet): MenuAction[] => [
      {
        label: 'Edit',
        to: pb.vpcSubnetsEdit({ ...vpcSelector, subnet: subnet.name }),
      },
      // TODO: only show if you have permission to do this
      {
        label: 'Delete',
        onActivate: confirmDelete({
          doDelete: () => deleteSubnet({ path: { subnet: subnet.id } }),
          label: subnet.name,
          resourceKind: 'VPC subnet',
        }),
      },
    ],
    [deleteSubnet, vpcSelector]
  )

  const columns = useMemo(
    () => [
      colHelper.accessor('name', {
        meta: { width: ColWidth.name },
        cell: makeLinkCell((subnet) => pb.vpcSubnetsEdit({ ...vpcSelector, subnet })),
      }),
      colHelper.accessor('description', Columns.description),
      colHelper.accessor((vpc) => [vpc.ipv4Block, vpc.ipv6Block] as const, {
        // two lines, IPv4 and IPv6
        meta: { width: { flexMin: ColWidth.ip } },
        header: 'IP Block',
        cell: (info) => <TwoLineCell value={[...info.getValue()]} />,
      }),
      colHelper.accessor('customRouterId', {
        header: 'Custom Router',
        meta: { width: ColWidth.xl },
        // RouterLinkCell needed, as we need to convert the customRouterId to the custom router's name
        cell: (info) => <RouterLinkCell routerId={info.getValue()} />,
      }),
      colHelper.accessor('timeCreated', Columns.timeCreated),
      getActionsCol(makeActions),
    ],
    [vpcSelector, makeActions]
  )

  const emptyState = (
    <EmptyMessage
      title="No VPC subnets"
      body="Create a VPC subnet to see it here"
      buttonText="New VPC subnet"
      buttonTo={pb.vpcSubnetsNew(vpcSelector)}
    />
  )

  const { table, query } = useQueryTable({
    id: 'vpc-subnets',
    query: subnetList(vpcSelector),
    columns,
    emptyState,
    rowHeight: 'large',
  })

  useQuickActions(
    () => [
      {
        value: 'New VPC subnet',
        navGroup: 'Actions',
        action: pb.vpcSubnetsNew(vpcSelector),
      },
      ...(query.data?.items || []).map((s) => ({
        value: s.name,
        navGroup: 'Edit VPC subnet',
        action: pb.vpcSubnetsEdit({ ...vpcSelector, subnet: s.name }),
      })),
    ],
    [vpcSelector, query.data]
  )

  return (
    <>
      <div className="mb-3 flex justify-end space-x-2">
        <CreateLink to={pb.vpcSubnetsNew(vpcSelector)}>New VPC subnet</CreateLink>
      </div>
      {table}
      <Outlet />
    </>
  )
}
