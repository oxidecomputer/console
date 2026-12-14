/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'

import { api, q, queryClient, useApiMutation, usePrefetchedQuery } from '@oxide/api'

import { DescriptionField } from '~/components/form/fields/DescriptionField'
import { ListboxField } from '~/components/form/fields/ListboxField'
import { NameField } from '~/components/form/fields/NameField'
import {
  customRouterDataToForm,
  customRouterFormToData,
  useCustomRouterItems,
} from '~/components/form/fields/useItemsList'
import { FormMetadata } from '~/components/form/FormMetadata'
import { SideModalForm } from '~/components/form/SideModalForm'
import { HL } from '~/components/HL'
import { titleCrumb } from '~/hooks/use-crumbs'
import { useVpcSubnetSelector } from '~/hooks/use-params'
import { addToast } from '~/stores/toast'
import { FormDivider } from '~/ui/lib/Divider'
import { SideModalFormDocs } from '~/ui/lib/ModalLinks'
import { PropertiesTable } from '~/ui/lib/PropertiesTable'
import { docLinks } from '~/util/links'
import { pb } from '~/util/path-builder'
import type * as PP from '~/util/path-params'

import type { Route } from './+types/subnet-edit'

type SubnetEditFormValues = {
  name: string
  description: string
  customRouter: string
}

const subnetView = ({ project, vpc, subnet }: PP.VpcSubnet) =>
  q(api.vpcSubnetView, { query: { project, vpc }, path: { subnet } })

export const handle = titleCrumb('Edit Subnet')

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { project, vpc, subnet } = params
  await queryClient.prefetchQuery(subnetView({ project, vpc, subnet }))
  return null
}

export default function EditSubnetForm() {
  const subnetSelector = useVpcSubnetSelector()
  const { project, vpc } = subnetSelector

  const navigate = useNavigate()
  const onDismiss = () => navigate(pb.vpcSubnets({ project, vpc }))

  const { data: subnet } = usePrefetchedQuery(subnetView(subnetSelector))

  const updateSubnet = useApiMutation(api.vpcSubnetUpdate, {
    onSuccess(subnet) {
      queryClient.invalidateEndpoint('vpcSubnetList')
      // prettier-ignore
      addToast(<>Subnet <HL>{subnet.name}</HL> updated</>)
      onDismiss()
    },
  })

  const defaultValues: SubnetEditFormValues = {
    name: subnet.name,
    description: subnet.description,
    customRouter: customRouterDataToForm(subnet.customRouterId),
  }

  const form = useForm({ defaultValues })
  const { isLoading, items } = useCustomRouterItems()

  return (
    <SideModalForm
      form={form}
      formType="edit"
      resourceName="VPC subnet"
      onDismiss={onDismiss}
      onSubmit={(body) => {
        updateSubnet.mutate({
          path: { subnet: subnet.name },
          query: { project, vpc },
          body: {
            name: body.name,
            description: body.description,
            customRouter: customRouterFormToData(body.customRouter),
          },
        })
      }}
      loading={updateSubnet.isPending || updateSubnet.isSuccess}
      submitError={updateSubnet.error}
    >
      <FormMetadata resource={subnet}>
        <PropertiesTable.Row label="IPv4 block">{subnet.ipv4Block}</PropertiesTable.Row>
        <PropertiesTable.Row label="IPv6 block">{subnet.ipv6Block}</PropertiesTable.Row>
      </FormMetadata>
      <NameField name="name" control={form.control} />
      <DescriptionField name="description" control={form.control} />
      <FormDivider />
      <ListboxField
        label="Custom router"
        name="customRouter"
        placeholder="Select a custom router"
        isLoading={isLoading}
        items={items}
        control={form.control}
        required
      />
      <SideModalFormDocs
        docs={[docLinks.vpcs]}
        apiOp="vpc_subnet_update"
        cliCmd="vpc/subnet/update"
      />
    </SideModalForm>
  )
}
