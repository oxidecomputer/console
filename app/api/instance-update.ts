/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import * as R from 'remeda'

import type {
  InstanceUpdate,
  InstanceUpdatePathParams,
  InstanceUpdateQueryParams,
} from './__generated__/Api'
import { api } from './client'

type Params = {
  path: InstanceUpdatePathParams
  query?: InstanceUpdateQueryParams
  body: Partial<InstanceUpdate>
}

/**
 * Partial version of `api.instanceUpdate` for `useApiMutation`: pass only the
 * fields to change.
 *
 * The update endpoint is a PUT that requires every field. We fill in the rest
 * from a fetch right before the update because the copy in the query cache can
 * be old, and sending that back would undo changes made outside this tab:
 * https://github.com/oxidecomputer/console/issues/3481
 */
export async function instanceUpdatePartial({ path, query, body }: Params) {
  const result = await api.instanceView({ path, query })
  if (result.type !== 'success') return result
  const instance = result.data
  return api.instanceUpdate({
    path,
    query,
    body: {
      ncpus: instance.ncpus,
      memory: instance.memory,
      bootDisk: instance.bootDiskId || null,
      cpuPlatform: instance.cpuPlatform || null,
      autoRestartPolicy: instance.autoRestartPolicy || null,
      enableJumboFrames: instance.enableJumboFrames,
      stopTimeoutSeconds: instance.stopTimeoutSeconds,
      virtualPlatform: instance.virtualPlatform,
      // Partial<InstanceUpdate> allows explicit `undefined` values, which would
      // clobber fetched fields when spread. `isDefined` filters out `undefined`
      // but keeps `null`.
      ...R.pickBy(body, R.isDefined),
    },
  })
}
