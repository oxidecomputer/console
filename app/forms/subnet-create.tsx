/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'

import { api, queryClient, useApiMutation } from '@oxide/api'

import { DescriptionField } from '~/components/form/fields/DescriptionField'
import { ListboxField } from '~/components/form/fields/ListboxField'
import { NameField } from '~/components/form/fields/NameField'
import { TextField } from '~/components/form/fields/TextField'
import {
  customRouterDataToForm,
  customRouterFormToData,
  useCustomRouterItems,
} from '~/components/form/fields/useItemsList'
import { SideModalForm } from '~/components/form/SideModalForm'
import { HL } from '~/components/HL'
import { titleCrumb } from '~/hooks/use-crumbs'
import { useVpcSelector } from '~/hooks/use-params'
import { addToast } from '~/stores/toast'
import { FormDivider } from '~/ui/lib/Divider'
import { SideModalFormDocs } from '~/ui/lib/ModalLinks'
import { docLinks } from '~/util/links'
import { pb } from '~/util/path-builder'

type SubnetCreateFormValues = {
  name: string
  description: string
  ipv4Block: string
  ipv6Block: string
  customRouter: string
}

const defaultValues: SubnetCreateFormValues = {
  name: '',
  description: '',
  ipv4Block: '',
  ipv6Block: '',
  // populate the form field with the value corresponding to an undefined custom
  // router on a subnet response
  customRouter: customRouterDataToForm(undefined),
}

export const handle = titleCrumb('New Subnet')

export default function CreateSubnetForm() {
  const vpcSelector = useVpcSelector()

  const navigate = useNavigate()
  const onDismiss = () => navigate(pb.vpcSubnets(vpcSelector))

  const createSubnet = useApiMutation(api.vpcSubnetCreate, {
    onSuccess(subnet) {
      queryClient.invalidateEndpoint('vpcSubnetList')
      onDismiss()
      // prettier-ignore
      addToast(<>Subnet <HL>{subnet.name}</HL> created</>)
    },
  })

  const form = useForm({ defaultValues })
  const { isLoading, items } = useCustomRouterItems()

  return (
    <SideModalForm
      form={form}
      formType="create"
      resourceName="VPC subnet"
      onDismiss={onDismiss}
      onSubmit={({ name, description, ipv4Block, ipv6Block, customRouter }) =>
        createSubnet.mutate({
          query: vpcSelector,
          body: {
            name,
            description,
            ipv4Block,
            ipv6Block: ipv6Block.trim() || undefined,
            customRouter: customRouterFormToData(customRouter),
          },
        })
      }
      loading={createSubnet.isPending || createSubnet.isSuccess}
      submitError={createSubnet.error}
    >
      <NameField name="name" control={form.control} />
      <DescriptionField name="description" control={form.control} />
      <FormDivider />
      <TextField name="ipv4Block" label="IPv4 block" required control={form.control} />
      <TextField name="ipv6Block" label="IPv6 block" control={form.control} />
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
        apiOp="vpc_subnet_create"
        cliCmd="vpc/subnet/create"
      />
    </SideModalForm>
  )
}
