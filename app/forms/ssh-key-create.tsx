/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'

import {
  api,
  queryClient,
  useApiMutation,
  type SshKey,
  type SshKeyCreate,
} from '@oxide/api'

import { DescriptionField } from '~/components/form/fields/DescriptionField'
import { NameField } from '~/components/form/fields/NameField'
import { TextField } from '~/components/form/fields/TextField'
import { SideModalForm } from '~/components/form/SideModalForm'
import { HL } from '~/components/HL'
import { addToast } from '~/stores/toast'
import { SideModalFormDocs } from '~/ui/lib/ModalLinks'
import { docLinks } from '~/util/links'
import { pb } from '~/util/path-builder'

const defaultValues: SshKeyCreate = {
  name: '',
  description: '',
  publicKey: '',
}

type Props = {
  onDismiss?: () => void
  onSuccess?: (sshKey: SshKey) => void
  message?: React.ReactNode
}

export function SSHKeyCreate({ onDismiss, onSuccess, message }: Props) {
  const navigate = useNavigate()

  const handleDismiss = onDismiss ? onDismiss : () => navigate(pb.sshKeys())

  const createSshKey = useApiMutation(api.currentUserSshKeyCreate, {
    onSuccess(sshKey) {
      queryClient.invalidateEndpoint('currentUserSshKeyList')
      onSuccess?.(sshKey)
      handleDismiss()
      // prettier-ignore
      addToast(<>SSH key <HL>{sshKey.name}</HL> created</>)
    },
  })
  const form = useForm({ defaultValues })

  return (
    <SideModalForm
      form={form}
      formType="create"
      resourceName="SSH key"
      title="Add SSH key"
      onDismiss={handleDismiss}
      onSubmit={(body) => createSshKey.mutate({ body })}
      loading={createSshKey.isPending || createSshKey.isSuccess}
      submitError={createSshKey.error}
    >
      <NameField name="name" control={form.control} />
      <DescriptionField name="description" control={form.control} />
      <TextField
        as="textarea"
        name="publicKey"
        label="Public key"
        required
        rows={8}
        control={form.control}
      />
      {message}
      <SideModalFormDocs
        docs={[docLinks.sshKeys]}
        apiOp="current_user_ssh_key_create"
        cliCmd="current-user/ssh-key/create"
      />
    </SideModalForm>
  )
}
