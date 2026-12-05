/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import type {
  VpcFirewallRulesUpdateQueryParams,
  VpcFirewallRuleUpdate,
} from './__generated__/Api'
import { api } from './client'
import { firewallRuleGetToPut } from './util'

/**
 * The update endpoint is a PUT that replaces the VPC's whole rule set. We
 * apply the change to a list fetched right before the PUT because the copy in
 * the query cache can be old. Building the request from that would undo rule
 * changes made outside this tab:
 * https://github.com/oxidecomputer/console/issues/3481
 *
 * Rules are matched by name because the server assigns every rule a new ID on
 * each update.
 * https://github.com/oxidecomputer/omicron/blob/0440aef/nexus/db-model/src/vpc_firewall_rule.rs#L302-L313
 */
async function updateRules(
  query: VpcFirewallRulesUpdateQueryParams,
  change: (rules: VpcFirewallRuleUpdate[]) => VpcFirewallRuleUpdate[]
) {
  const result = await api.vpcFirewallRulesView({ query })
  if (result.type !== 'success') return result
  const rules = change(result.data.rules.map(firewallRuleGetToPut))
  return api.vpcFirewallRulesUpdate({ query, body: { rules } })
}

type CreateParams = {
  query: VpcFirewallRulesUpdateQueryParams
  rule: VpcFirewallRuleUpdate
}

/** Add one firewall rule to a VPC. */
export function firewallRuleCreate({ query, rule }: CreateParams) {
  return updateRules(query, (rules) => [...rules, rule])
}

type UpdateParams = {
  query: VpcFirewallRulesUpdateQueryParams
  /** The rule's current name, which differs from `rule.name` on rename */
  name: string
  rule: VpcFirewallRuleUpdate
}

/** Replace the firewall rule called `name` with `rule`. */
export function firewallRuleUpdate({ query, name, rule }: UpdateParams) {
  return updateRules(query, (rules) => [...rules.filter((r) => r.name !== name), rule])
}

type DeleteParams = { query: VpcFirewallRulesUpdateQueryParams; name: string }

/** Delete the firewall rule called `name`. */
export function firewallRuleDelete({ query, name }: DeleteParams) {
  return updateRules(query, (rules) => rules.filter((r) => r.name !== name))
}
