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
  firewallRuleUpdate,
  q,
  queryClient,
  useApiMutation,
  usePrefetchedQuery,
} from '@oxide/api'

import { trigger404 } from '~/components/ErrorBoundary'
import { FormMetadata } from '~/components/form/FormMetadata'
import { SideModalForm } from '~/components/form/SideModalForm'
import { HL } from '~/components/HL'
import { titleCrumb } from '~/hooks/use-crumbs'
import { useFirewallRuleSelector, useVpcSelector } from '~/hooks/use-params'
import { addToast } from '~/stores/toast'
import { ALL_ISH } from '~/util/consts'
import { invariant } from '~/util/invariant'
import { pb } from '~/util/path-builder'

import type { Route } from './+types/firewall-rules-edit'
import { CommonFields } from './firewall-rules-common'
import { valuesToRuleUpdate, type FirewallRuleValues } from './firewall-rules-util'

export const handle = titleCrumb('Edit Rule')

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const { project, vpc, rule } = params

  const [firewallRules] = await Promise.all([
    queryClient.fetchQuery(q(api.vpcFirewallRulesView, { query: { project, vpc } })),
    queryClient.prefetchQuery(q(api.instanceList, { query: { project, limit: ALL_ISH } })),
    queryClient.prefetchQuery(q(api.vpcList, { query: { project, limit: ALL_ISH } })),
    queryClient.prefetchQuery(
      q(api.vpcSubnetList, { query: { project, vpc, limit: ALL_ISH } })
    ),
  ])

  const originalRule = firewallRules.rules.find((r) => r.name === rule)
  if (!originalRule) throw trigger404

  return null
}

export default function EditFirewallRuleForm() {
  const { project, vpc, rule } = useFirewallRuleSelector()
  const vpcSelector = useVpcSelector()

  const { data: firewallRules } = usePrefetchedQuery(
    q(api.vpcFirewallRulesView, { query: { project, vpc } })
  )

  const originalRule = firewallRules.rules.find((r) => r.name === rule)

  // we shouldn't hit this because of the trigger404 in the loader
  invariant(originalRule, 'Firewall rule must exist')

  const navigate = useNavigate()
  const onDismiss = () => navigate(pb.vpcFirewallRules(vpcSelector))

  const updateRule = useApiMutation(firewallRuleUpdate, {
    onSuccess(_updatedRules, { rule: updatedRule }) {
      // Nav before the invalidate because I once saw the above invariant fail
      // briefly after successful edit (error page flashed but then we land
      // on the rules list ok) and I think it was a race condition where the
      // invalidate managed to complete while the modal was still open.
      onDismiss()
      queryClient.invalidateEndpoint('vpcFirewallRulesView')

      // prettier-ignore
      addToast(<>Firewall rule <HL>{updatedRule.name}</HL> updated</>)
    },
  })

  const defaultValues: FirewallRuleValues = {
    enabled: originalRule.status === 'enabled',
    name: originalRule.name,
    description: originalRule.description,

    action: originalRule.action,
    direction: originalRule.direction,
    priority: originalRule.priority,

    targets: originalRule.targets,
    ports: originalRule.filters.ports || [],
    protocols: originalRule.filters.protocols || [],
    hosts: originalRule.filters.hosts || [],
  }

  const form = useForm({ defaultValues })

  // TODO: uhhhh how can this happen
  if (Object.keys(originalRule).length === 0) return null

  // note different filter logic from create: filter out the rule with the
  // *original* name because we need to overwrite that rule
  const otherRules = firewallRules.rules.filter((r) => r.name !== originalRule.name)

  return (
    <SideModalForm
      form={form}
      formType="edit"
      resourceName="rule"
      onDismiss={onDismiss}
      onSubmit={(values) =>
        updateRule.mutate({
          query: vpcSelector,
          // the original name, in case the edit renames the rule
          name: originalRule.name,
          rule: valuesToRuleUpdate(values),
        })
      }
      // validationSchema={validationSchema}
      // validateOnBlur
      loading={updateRule.isPending || updateRule.isSuccess}
      submitError={updateRule.error}
    >
      <FormMetadata resource={originalRule} />
      <CommonFields
        control={form.control}
        // error if name is being changed to something that conflicts with some other rule
        nameTaken={(name) => !!otherRules.find((r) => r.name === name)}
        error={updateRule.error}
      />
    </SideModalForm>
  )
}
