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
import { NameField } from '~/components/form/fields/NameField'
import { FormMetadata } from '~/components/form/FormMetadata'
import { SideModalForm } from '~/components/form/SideModalForm'
import { HL } from '~/components/HL'
import { titleCrumb } from '~/hooks/use-crumbs'
import { addToast } from '~/stores/toast'
import { SideModalFormDocs } from '~/ui/lib/ModalLinks'
import { docLinks } from '~/util/links'
import { pb } from '~/util/path-builder'
import type * as PP from '~/util/path-params'

import type { Route } from './+types/project-edit'

const projectView = ({ project }: PP.Project) => q(api.projectView, { path: { project } })

export const handle = titleCrumb('Edit project')

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { project } = params
  await queryClient.prefetchQuery(projectView({ project }))
  return null
}

export default function EditProjectSideModalForm({ params }: Route.ComponentProps) {
  const navigate = useNavigate()

  const projectSelector = { project: params.project }

  const onDismiss = () => navigate(pb.projects())

  const { data: project } = usePrefetchedQuery(projectView(projectSelector))

  const editProject = useApiMutation(api.projectUpdate, {
    onSuccess(project) {
      // refetch list of projects in sidebar
      queryClient.invalidateEndpoint('projectList')
      // avoid the project fetch when the project page loads since we have the data
      const { queryKey } = projectView({ project: project.name })
      queryClient.setQueryData(queryKey, project)
      // prettier-ignore
      addToast(<>Project <HL>{project.name}</HL> updated</>)
      onDismiss()
    },
  })

  const form = useForm({ defaultValues: project })

  return (
    <SideModalForm
      form={form}
      formType="edit"
      resourceName="project"
      onDismiss={onDismiss}
      onSubmit={({ name, description }) => {
        editProject.mutate({ path: projectSelector, body: { name, description } })
      }}
      loading={editProject.isPending || editProject.isSuccess}
      submitError={editProject.error}
    >
      <FormMetadata resource={project} />
      <NameField name="name" control={form.control} />
      <DescriptionField name="description" control={form.control} />
      <SideModalFormDocs
        docs={[docLinks.projects]}
        apiOp="project_update"
        cliCmd="project/update"
      />
    </SideModalForm>
  )
}
