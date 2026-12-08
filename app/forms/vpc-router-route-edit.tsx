/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import * as R from 'remeda'

import { api, q, queryClient, useApiMutation, usePrefetchedQuery } from '@oxide/api'
import { Badge } from '@oxide/design-system/ui'

import { FormMetadata } from '~/components/form/FormMetadata'
import { SideModalForm } from '~/components/form/SideModalForm'
import { HL } from '~/components/HL'
import {
  RouteFormDocs,
  RouteFormFields,
  routeFormMessage,
  type RouteFormValues,
} from '~/forms/vpc-router-route-common'
import { titleCrumb } from '~/hooks/use-crumbs'
import { useVpcRouterRouteSelector } from '~/hooks/use-params'
import { addToast } from '~/stores/toast'
import { PropertiesTable } from '~/ui/lib/PropertiesTable'
import { ALL_ISH } from '~/util/consts'
import { pb } from '~/util/path-builder'

import type { Route } from './+types/vpc-router-route-edit'

export const handle = titleCrumb('Edit Route')

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { project, vpc, router, route } = params
  await Promise.all([
    queryClient.prefetchQuery(
      q(api.vpcRouterRouteView, {
        path: { route },
        query: { project, vpc, router },
      })
    ),
    queryClient.prefetchQuery(
      q(api.vpcSubnetList, { query: { project, vpc, limit: ALL_ISH } })
    ),
    queryClient.prefetchQuery(q(api.instanceList, { query: { project, limit: ALL_ISH } })),
    queryClient.prefetchQuery(
      q(api.internetGatewayList, { query: { project, vpc, limit: ALL_ISH } })
    ),
  ])
  return null
}

export default function EditRouterRouteSideModalForm() {
  const { route: routeName, ...routerSelector } = useVpcRouterRouteSelector()
  const navigate = useNavigate()
  const { data: route } = usePrefetchedQuery(
    q(api.vpcRouterRouteView, {
      path: { route: routeName },
      query: routerSelector,
    })
  )

  const defaultValues: RouteFormValues = R.pick(route, [
    'name',
    'description',
    'target',
    'destination',
  ])
  const form = useForm({ defaultValues })
  const disabled = route?.kind === 'vpc_subnet'

  const updateRouterRoute = useApiMutation(api.vpcRouterRouteUpdate, {
    onSuccess(updatedRoute) {
      queryClient.invalidateEndpoint('vpcRouterRouteList')
      queryClient.invalidateEndpoint('vpcRouterRouteView')
      // prettier-ignore
      addToast(<>Route <HL>{updatedRoute.name}</HL> updated</>)
      navigate(pb.vpcRouter(routerSelector))
    },
  })

  return (
    <SideModalForm
      form={form}
      formType="edit"
      resourceName="route"
      onDismiss={() => navigate(pb.vpcRouter(routerSelector))}
      onSubmit={({ name, description, destination, target }) =>
        updateRouterRoute.mutate({
          path: { route: routeName },
          query: routerSelector,
          body: {
            name,
            description,
            destination,
            // drop has no value
            target: target.type === 'drop' ? { type: target.type } : target,
          },
        })
      }
      loading={updateRouterRoute.isPending || updateRouterRoute.isSuccess}
      submitError={updateRouterRoute.error}
      submitDisabled={disabled ? routeFormMessage.vpcSubnetNotModifiable : undefined}
    >
      <FormMetadata resource={route}>
        <PropertiesTable.Row label="Kind">
          <Badge color="neutral">{route.kind.replace('_', ' ')}</Badge>
        </PropertiesTable.Row>
      </FormMetadata>
      <RouteFormFields form={form} disabled={disabled} />
      <RouteFormDocs apiOp="vpc_router_route_update" cliCmd="vpc/router/route/update" />
    </SideModalForm>
  )
}
