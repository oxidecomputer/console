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
  q,
  queryClient,
  useApiMutation,
  usePrefetchedQuery,
  type ImageCreate,
} from '@oxide/api'

import { DescriptionField } from '~/components/form/fields/DescriptionField'
import { NameField } from '~/components/form/fields/NameField'
import { TextField } from '~/components/form/fields/TextField'
import { SideModalForm } from '~/components/form/SideModalForm'
import { HL } from '~/components/HL'
import { titleCrumb } from '~/hooks/use-crumbs'
import { useProjectSnapshotSelector } from '~/hooks/use-params'
import { addToast } from '~/stores/toast'
import { FormDivider } from '~/ui/lib/Divider'
import { SideModalFormDocs } from '~/ui/lib/ModalLinks'
import { PropertiesTable } from '~/ui/lib/PropertiesTable'
import { docLinks } from '~/util/links'
import { pb } from '~/util/path-builder'
import type * as PP from '~/util/path-params'
import { formatBytes } from '~/util/units'

import type { Route } from './+types/image-from-snapshot'

const defaultValues: Omit<ImageCreate, 'source'> = {
  name: '',
  description: '',
  os: '',
  version: '',
}

const snapshotView = ({ project, snapshot }: PP.Snapshot) =>
  q(api.snapshotView, { path: { snapshot }, query: { project } })

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { project, snapshot } = params
  await queryClient.prefetchQuery(snapshotView({ project, snapshot }))
  return null
}

export const handle = titleCrumb('Create image from snapshot')

export default function CreateImageFromSnapshotSideModalForm() {
  const { snapshot, project } = useProjectSnapshotSelector()
  const { data } = usePrefetchedQuery(snapshotView({ project, snapshot }))
  const navigate = useNavigate()

  const onDismiss = () => navigate(pb.snapshots({ project }))

  const createImage = useApiMutation(api.imageCreate, {
    onSuccess(image) {
      queryClient.invalidateEndpoint('imageList')
      // prettier-ignore
      addToast(<>Image <HL>{image.name}</HL> created</>)
      onDismiss()
    },
  })

  const form = useForm({
    defaultValues: {
      ...defaultValues,
      name: data.name,
    },
  })

  return (
    <SideModalForm
      form={form}
      formType="create"
      resourceName="image"
      title="Create image from snapshot"
      submitLabel="Create image"
      onDismiss={onDismiss}
      onSubmit={(body) =>
        createImage.mutate({
          query: { project },
          body: { ...body, source: { type: 'snapshot', id: data.id } },
        })
      }
      submitError={createImage.error}
      loading={createImage.isPending || createImage.isSuccess}
    >
      <PropertiesTable>
        <PropertiesTable.Row label="Snapshot">{data.name}</PropertiesTable.Row>
        <PropertiesTable.Row label="Project">{project}</PropertiesTable.Row>
        <PropertiesTable.Row label="Size">
          {formatBytes(data.size).label}
        </PropertiesTable.Row>
      </PropertiesTable>
      <FormDivider />

      <NameField name="name" control={form.control} required />
      <DescriptionField name="description" control={form.control} required />
      <TextField name="os" label="OS" control={form.control} required />
      <TextField name="version" control={form.control} required />
      <SideModalFormDocs
        docs={[docLinks.images]}
        apiOp="image_create"
        cliCmd="image/create"
      />
    </SideModalForm>
  )
}
