/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { useForm, useWatch } from 'react-hook-form'

import {
  api,
  queryClient,
  updateRole,
  useActorsNotInPolicy,
  useApiMutation,
  type FleetRole,
} from '@oxide/api'
import { Access16Icon } from '@oxide/design-system/icons/react'

import { ComboboxField } from '~/components/form/fields/ComboboxField'
import { SideModalForm } from '~/components/form/SideModalForm'
import { addToast } from '~/stores/toast'
import { SideModalFormDocs } from '~/ui/lib/ModalLinks'
import { ResourceLabel } from '~/ui/lib/SideModal'
import { docLinks } from '~/util/links'

import {
  actorToItem,
  OwnAdminDemotionConfirm,
  RoleRadioField,
  useOwnAdminDemotion,
  type AddRoleModalProps,
  type EditRoleModalProps,
} from './access-util'

export function FleetAccessAddUserSideModal({
  onDismiss,
  policy,
}: AddRoleModalProps<FleetRole>) {
  const actors = useActorsNotInPolicy(policy)

  const updatePolicy = useApiMutation(api.systemPolicyUpdate, {
    onSuccess: () => {
      queryClient.invalidateEndpoint('systemPolicyView')
      addToast({ content: 'Role assigned' })
      onDismiss()
    },
  })

  const form = useForm<{ identityId: string; roleName: FleetRole }>({
    defaultValues: { identityId: '', roleName: 'viewer' },
  })

  return (
    <SideModalForm
      form={form}
      formType="create"
      resourceName="role"
      title="Add user or group"
      submitLabel="Assign role"
      onDismiss={() => {
        updatePolicy.reset() // clear API error state so it doesn't persist on next open
        onDismiss()
      }}
      onSubmit={({ identityId, roleName }) => {
        // actor is guaranteed to be in the list because it came from there
        const identityType = actors.find((a) => a.id === identityId)!.identityType

        updatePolicy.mutate({
          body: updateRole({ identityId, identityType, roleName }, policy),
        })
      }}
      loading={updatePolicy.isPending || updatePolicy.isSuccess}
      submitError={updatePolicy.error}
    >
      <ComboboxField
        placeholder="Select a user or group"
        name="identityId"
        items={actors.map(actorToItem)}
        label="User or group"
        required
        control={form.control}
      />
      <RoleRadioField name="roleName" control={form.control} scope="Fleet" />
      <SideModalFormDocs
        docs={[docLinks.access]}
        apiOp="system_policy_update"
        cliCmd="system/policy/update"
      />
    </SideModalForm>
  )
}

export function FleetAccessEditUserSideModal({
  onDismiss,
  name,
  identityId,
  identityType,
  policy,
  defaultValues,
  isMemberOfGroup,
  keepsEditAccess,
}: EditRoleModalProps<FleetRole>) {
  const updatePolicy = useApiMutation(api.systemPolicyUpdate, {
    onSuccess: () => {
      queryClient.invalidateEndpoint('systemPolicyView')
      addToast({ content: 'Role updated' })
      onDismiss()
    },
  })
  const form = useForm({ defaultValues })
  const roleName = useWatch({ control: form.control, name: 'roleName' })
  const demotion = useOwnAdminDemotion({
    policy,
    identityId,
    name,
    roleName,
    isMemberOfGroup,
    keepsEditAccess,
  })

  return (
    <SideModalForm
      form={form}
      formType="edit"
      resourceName="role"
      title="Edit fleet role"
      submitDisabled={demotion.submitDisabled}
      subtitle={
        <ResourceLabel>
          <Access16Icon /> {name}
        </ResourceLabel>
      }
      onSubmit={({ roleName }) => {
        if (!roleName) return
        updatePolicy.mutate({
          body: updateRole({ identityId, identityType, roleName }, policy),
        })
      }}
      loading={updatePolicy.isPending || updatePolicy.isSuccess}
      submitError={updatePolicy.error}
      onDismiss={() => {
        updatePolicy.reset() // clear API error state so it doesn't persist on next open
        onDismiss()
      }}
    >
      <RoleRadioField name="roleName" control={form.control} scope="Fleet" />
      <OwnAdminDemotionConfirm scope="fleet" demotion={demotion} />
      <SideModalFormDocs
        docs={[docLinks.access]}
        apiOp="system_policy_update"
        cliCmd="system/policy/update"
      />
    </SideModalForm>
  )
}
