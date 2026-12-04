/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { useCallback } from 'react'
import { Outlet, useNavigate } from 'react-router'

import { Networking16Icon, Networking24Icon } from '@oxide/design-system/icons/react'
import { Badge } from '@oxide/design-system/ui'

import {
  api,
  getListQFn,
  q,
  queryClient,
  useApiMutation,
  usePrefetchedQuery,
  type RouteDestination,
  type RouterRoute,
  type RouteTarget,
} from '~/api'
import { CopyIdItem } from '~/components/CopyIdItem'
import { DocsPopover } from '~/components/DocsPopover'
import { HL } from '~/components/HL'
import { MoreActionsMenu } from '~/components/MoreActionsMenu'
import { routeFormMessage } from '~/forms/vpc-router-route-common'
import { makeCrumb } from '~/hooks/use-crumbs'
import { useVpcRouterSelector } from '~/hooks/use-params'
import { useQuickActions } from '~/hooks/use-quick-actions'
import { confirmAction } from '~/stores/confirm-action'
import { addToast } from '~/stores/toast'
import { LinkCell } from '~/table/cells/LinkCell'
import { TypeValueCell } from '~/table/cells/TypeValueCell'
import { createColumnHelper } from '~/table/column-helper'
import { useColsWithActions, type MenuAction } from '~/table/columns/action-col'
import { ColWidth } from '~/table/columns/common'
import { useQueryTable } from '~/table/QueryTable'
import { CardBlock } from '~/ui/lib/CardBlock'
import { CreateButton, CreateLink } from '~/ui/lib/CreateButton'
import { Divider } from '~/ui/lib/Divider'
import { EmptyMessage } from '~/ui/lib/EmptyMessage'
import { PageHeader, PageTitle } from '~/ui/lib/PageHeader'
import { PropertiesTable } from '~/ui/lib/PropertiesTable'
import { docLinks } from '~/util/links'
import { pb } from '~/util/path-builder'
import type * as PP from '~/util/path-params'

import type { Route } from './+types/RouterPage'

export const handle = makeCrumb((p) => p.router!)

const routerView = ({ project, vpc, router }: PP.VpcRouter) =>
  q(api.vpcRouterView, { path: { router }, query: { vpc, project } })

const routeList = (query: PP.VpcRouter) => getListQFn(api.vpcRouterRouteList, { query })

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { project, vpc, router } = params
  const routerSelector = { project, vpc, router }
  await Promise.all([
    queryClient.prefetchQuery(routerView(routerSelector)),
    queryClient.prefetchQuery(routeList(routerSelector).optionsFn()),
  ])
  return null
}

const routeTypes = {
  drop: 'Drop',
  ip: 'IP',
  ip_net: 'IP network',
  instance: 'Instance',
  internet_gateway: 'Gateway',
  subnet: 'VPC subnet',
  vpc: 'VPC',
}

const routerRoutesColHelper = createColumnHelper<RouterRoute>()

// All will have a type and a value except `Drop`, which only has a type
const RouterRouteTypeValueBadge = ({
  type,
  value,
}: {
  type: (RouteDestination | RouteTarget)['type']
  value?: string
}) => {
  return value ? (
    <TypeValueCell key={`${type}|${value}`} type={routeTypes[type]} value={value} />
  ) : (
    <Badge>{routeTypes[type]}</Badge>
  )
}

/** Reads route params so the name column can stay static */
const NameCell = ({ route }: { route: string }) => {
  const selector = useVpcRouterSelector()
  return <LinkCell to={pb.vpcRouterRouteEdit({ ...selector, route })}>{route}</LinkCell>
}

const routerRoutesStaticCols = [
  routerRoutesColHelper.accessor('name', {
    meta: { width: ColWidth.name },
    header: 'Name',
    cell: (info) => <NameCell route={info.getValue()} />,
  }),
  routerRoutesColHelper.accessor('kind', {
    header: 'Kind',
    meta: { width: ColWidth.md },
    cell: (info) => <Badge color="neutral">{info.getValue().replace('_', ' ')}</Badge>,
  }),
  routerRoutesColHelper.accessor('destination', {
    meta: { width: 'flex' },
    header: 'Destination',
    cell: (info) => <RouterRouteTypeValueBadge {...info.getValue()} />,
  }),
  routerRoutesColHelper.accessor('target', {
    meta: { width: 'flex' },
    header: 'Target',
    cell: (info) => <RouterRouteTypeValueBadge {...info.getValue()} />,
  }),
]

export default function RouterPage() {
  const { project, vpc, router } = useVpcRouterSelector()
  const { data: routerData } = usePrefetchedQuery(routerView({ project, vpc, router }))

  const { mutateAsync: deleteRouterRoute } = useApiMutation(api.vpcRouterRouteDelete, {
    onSuccess() {
      queryClient.invalidateEndpoint('vpcRouterRouteList')
      // We only have the ID, so will show a generic confirmation message
      addToast({ content: 'Route deleted' })
    },
  })

  const emptyState = (
    <EmptyMessage
      icon={<Networking24Icon />}
      title="No routes"
      body="Add a route to see it here"
      buttonText="New route"
      buttonTo={pb.vpcRouterRoutesNew({ project, vpc, router })}
    />
  )
  const navigate = useNavigate()

  const makeRangeActions = useCallback(
    (routerRoute: RouterRoute): MenuAction[] => [
      {
        label: 'Edit',
        onActivate: () => {
          // the edit view has its own loader, but we can make the modal open
          // instantaneously by preloading the fetch result
          const { queryKey } = q(api.vpcRouterRouteView, {
            path: { route: routerRoute.name },
            query: { project, vpc, router },
          })
          queryClient.setQueryData(queryKey, routerRoute)
          navigate(pb.vpcRouterRouteEdit({ project, vpc, router, route: routerRoute.name }))
        },
        disabled:
          routerRoute.kind === 'vpc_subnet' && routeFormMessage.vpcSubnetNotModifiable,
      },
      {
        label: 'Delete',
        className: 'destructive',
        onActivate: () =>
          confirmAction({
            doAction: () => deleteRouterRoute({ path: { route: routerRoute.id } }),
            errorTitle: 'Could not delete route',
            modalTitle: 'Delete route',
            modalContent: (
              <p>
                Are you sure you want to delete route <HL>{routerRoute.name}</HL>?
              </p>
            ),
            actionType: 'danger',
          }),
        disabled:
          routerData.kind === 'system' && routeFormMessage.noDeletingRoutesOnSystemRouter,
      },
    ],
    [navigate, project, vpc, router, deleteRouterRoute, routerData]
  )
  const columns = useColsWithActions(routerRoutesStaticCols, makeRangeActions)
  const { table } = useQueryTable({
    id: 'router-routes',
    query: routeList({ project, vpc, router }),
    columns,
    emptyState,
  })
  // user-provided routes cannot be added to a system router
  // https://github.com/oxidecomputer/omicron/blob/914f5fd7d51f9b060dcc0382a30b607e25df49b2/nexus/src/app/vpc_router.rs#L201-L205
  const canCreateNewRoute = routerData.kind === 'custom'

  useQuickActions(
    () =>
      canCreateNewRoute
        ? [
            {
              value: 'New route',
              navGroup: 'Actions',
              action: pb.vpcRouterRoutesNew({ project, vpc, router }),
            },
          ]
        : [],
    [canCreateNewRoute, project, vpc, router]
  )

  return (
    <>
      <PageHeader>
        <PageTitle icon={<Networking24Icon />}>{router}</PageTitle>
        <div className="inline-flex gap-2">
          <DocsPopover
            heading="routers"
            icon={<Networking16Icon />}
            summary="A router is a collection of routes that control where traffic leaving a VPC subnet is forwarded based on its destination."
            links={[docLinks.routers, docLinks.routes]}
          />
          <MoreActionsMenu label="Router actions">
            <CopyIdItem id={routerData.id} />
          </MoreActionsMenu>
        </div>
      </PageHeader>
      <PropertiesTable columns={2} className="-mt-8 mb-8">
        <PropertiesTable.DescriptionRow description={routerData.description} />
        <PropertiesTable.Row label="Kind">
          <Badge color="neutral">{routerData.kind}</Badge>
        </PropertiesTable.Row>
        <PropertiesTable.DateRow date={routerData.timeCreated} label="Created" />
        <PropertiesTable.DateRow date={routerData.timeModified} label="Last Modified" />
      </PropertiesTable>
      <Divider className="my-8" />
      <CardBlock>
        <CardBlock.Header title="Routes" description="Rules for directing network traffic">
          {canCreateNewRoute ? (
            <CreateLink to={pb.vpcRouterRoutesNew({ project, vpc, router })}>
              New route
            </CreateLink>
          ) : (
            <CreateButton
              disabled
              disabledReason={routeFormMessage.noNewRoutesOnSystemRouter}
            >
              New route
            </CreateButton>
          )}
        </CardBlock.Header>
        <CardBlock.Body>{table}</CardBlock.Body>
      </CardBlock>
      <Outlet />
    </>
  )
}
