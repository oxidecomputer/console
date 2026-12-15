/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { expect, test } from '@playwright/test'

import { expectToast } from './utils'

test('can update CPU platform preference', async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db1')

  // go to settings tab
  await page.getByRole('tab', { name: 'settings' }).click()

  // Scope to the CPU platform card to avoid ambiguity with other Save buttons
  const cpuPlatformSection = page.locator('form', {
    has: page.getByRole('heading', { name: 'CPU platform' }),
  })
  const save = cpuPlatformSection.getByRole('button', { name: 'Save' })
  const platformListbox = cpuPlatformSection.getByRole('button', { name: 'Required CPU' })

  await expect(save).toBeDisabled()

  // verify initial state is "No requirement"
  await expect(platformListbox).toContainText('No requirement')

  // change to AMD Milan
  await platformListbox.click()
  await page.getByRole('option', { name: 'AMD Milan' }).click()
  await expect(save).toBeEnabled()
  await save.click()

  await expectToast(page, 'CPU platform preference updated')
  await expect(platformListbox).toContainText('AMD Milan')
  await expect(save).toBeDisabled()

  // change to AMD Turin
  await platformListbox.click()
  await page.getByRole('option', { name: 'AMD Turin' }).click()
  await expect(save).toBeEnabled()
  await save.click()

  await expectToast(page, 'CPU platform preference updated')
  await expect(platformListbox).toContainText('AMD Turin')
  await expect(save).toBeDisabled()

  // change back to No requirement
  await platformListbox.click()
  await page.getByRole('option', { name: 'No requirement' }).click()
  await expect(save).toBeEnabled()
  await save.click()

  await expectToast(page, 'CPU platform preference updated')
  await expect(platformListbox).toContainText('No requirement')
  await expect(save).toBeDisabled()
})

test('instance on earlier AMD Turin version can move to the current one', async ({
  page,
}) => {
  // db3 has cpu_platform amd_turin
  await page.goto('/projects/mock-project/instances/db3')
  await page.getByRole('tab', { name: 'settings' }).click()

  const cpuPlatformSection = page.locator('form', {
    has: page.getByRole('heading', { name: 'CPU platform' }),
  })
  const save = cpuPlatformSection.getByRole('button', { name: 'Save' })
  const platformListbox = cpuPlatformSection.getByRole('button', { name: 'Required CPU' })
  const earlierVersionNote = cpuPlatformSection.getByText(
    'This instance uses an earlier version of the AMD Turin platform'
  )

  await expect(platformListbox).toContainText('AMD Turin (earlier version)')
  await expect(earlierVersionNote).toBeVisible()

  await platformListbox.click()
  await expect(page.getByRole('option')).toHaveText([
    'No requirement',
    'AMD Milan',
    'AMD Turin',
    'AMD Turin (earlier version)',
  ])

  await page.getByRole('option', { name: 'AMD Turin', exact: true }).click()
  await save.click()
  await expectToast(page, 'CPU platform preference updated')
  await expect(platformListbox).toContainText('AMD Turin')
  await expect(platformListbox).not.toContainText('earlier version')
  await expect(earlierVersionNote).toBeHidden()

  // the earlier version is no longer offered once the instance has moved off it
  await platformListbox.click()
  await expect(page.getByRole('option')).toHaveText([
    'No requirement',
    'AMD Milan',
    'AMD Turin',
  ])
})
