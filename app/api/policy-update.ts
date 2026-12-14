/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

/*
 * Change one identity's role in a fleet, silo, or project policy. For
 * `useApiMutation`.
 *
 * The update endpoints are PUTs that replace the whole policy. We apply the
 * change to a policy fetched right before the PUT because the copy in the query
 * cache can be old. Building the request from that would undo role changes made
 * outside this tab:
 * https://github.com/oxidecomputer/console/issues/3481
 */
import type {
  FleetRole,
  ProjectPolicyUpdatePathParams,
  ProjectRole,
  SiloRole,
} from './__generated__/Api'
import { api } from './client'
import {
  deleteRole,
  updateRole,
  type Policy,
  type RoleAssignment,
  type RoleKey,
} from './roles'

type Change<Role extends RoleKey> = (policy: Policy<Role>) => Policy<Role>

async function updateFleetPolicy(change: Change<FleetRole>) {
  const result = await api.systemPolicyView({})
  if (result.type !== 'success') return result
  return api.systemPolicyUpdate({ body: change(result.data) })
}

async function updateSiloPolicy(change: Change<SiloRole>) {
  const result = await api.policyView({})
  if (result.type !== 'success') return result
  return api.policyUpdate({ body: change(result.data) })
}

async function updateProjectPolicy(
  path: ProjectPolicyUpdatePathParams,
  change: Change<ProjectRole>
) {
  const result = await api.projectPolicyView({ path })
  if (result.type !== 'success') return result
  return api.projectPolicyUpdate({ path, body: change(result.data) })
}

type UpdateParams<Role extends RoleKey> = { assignment: RoleAssignment<Role> }
type DeleteParams = { identityId: string }
type ProjectPath = { path: ProjectPolicyUpdatePathParams }

/** Give an identity a fleet role in place of any it has. */
export function fleetRoleUpdate({ assignment }: UpdateParams<FleetRole>) {
  return updateFleetPolicy((policy) => updateRole(assignment, policy))
}

/** Remove an identity's fleet role. */
export function fleetRoleDelete({ identityId }: DeleteParams) {
  return updateFleetPolicy((policy) => deleteRole(identityId, policy))
}

/** Give an identity a silo role in place of any it has. */
export function siloRoleUpdate({ assignment }: UpdateParams<SiloRole>) {
  return updateSiloPolicy((policy) => updateRole(assignment, policy))
}

/** Remove an identity's silo role. */
export function siloRoleDelete({ identityId }: DeleteParams) {
  return updateSiloPolicy((policy) => deleteRole(identityId, policy))
}

/** Give an identity a project role in place of any it has. */
export function projectRoleUpdate({
  path,
  assignment,
}: ProjectPath & UpdateParams<ProjectRole>) {
  return updateProjectPolicy(path, (policy) => updateRole(assignment, policy))
}

/** Remove an identity's project role. */
export function projectRoleDelete({ path, identityId }: ProjectPath & DeleteParams) {
  return updateProjectPolicy(path, (policy) => deleteRole(identityId, policy))
}
