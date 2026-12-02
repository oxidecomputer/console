/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import type { InstanceCpuPlatform } from '~/api'
import type { ListboxItem } from '~/ui/lib/Listbox'

export type FormCpuPlatform = InstanceCpuPlatform | 'none'

/**
 * `amd_turin` is retained for instances that requested it before
 * `amd_turin_v2` existed, so it is only offered when it is the instance's
 * current value. Plain "AMD Turin" always means `amd_turin_v2`.
 * See more on the earlier version: https://github.com/oxidecomputer/omicron/pull/10560
 */
export const getCpuPlatformItems = (
  current?: InstanceCpuPlatform | null
): ListboxItem<FormCpuPlatform>[] => [
  { value: 'none', label: 'No requirement' },
  { value: 'amd_milan', label: 'AMD Milan' },
  { value: 'amd_turin_v2', label: 'AMD Turin' },
  ...(current === 'amd_turin'
    ? [{ value: 'amd_turin' as const, label: 'AMD Turin (earlier version)' }]
    : []),
]
