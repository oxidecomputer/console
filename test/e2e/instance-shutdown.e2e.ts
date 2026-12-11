/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import {
  clickRowActions,
  expect,
  expectRowVisible,
  expectToast,
  fillNumberInput,
  test,
  type Page,
} from './utils'

const shutdownCard = (page: Page) => page.getByRole('form', { name: 'Shutdown' })

const stopTimeout = (page: Page) =>
  shutdownCard(page).getByRole('textbox', { name: 'Stop timeout' })

const expectInstanceState = async (page: Page, instance: string, state: string) => {
  await expectRowVisible(page.getByRole('table'), {
    name: instance,
    state: expect.stringMatching(new RegExp(`^${state}\\d+s$`)),
  })
}

test('set and clear a stop timeout', async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db1/settings')

  const save = shutdownCard(page).getByRole('button', { name: 'Save' })
  const timeout = stopTimeout(page)

  await expect(timeout).toHaveValue('0')
  await expect(save).toBeDisabled()

  await fillNumberInput(timeout, '120')
  await save.click()

  await expectToast(page, 'Instance stop timeout updated')
  await expect(save).toBeDisabled()

  // remount the card from the refetched instance to show it persisted
  await page.getByRole('tab', { name: 'Storage' }).click()
  await page.getByRole('tab', { name: 'Settings' }).click()
  await expect(timeout).toHaveValue('120')

  await fillNumberInput(timeout, '0')
  await save.click()
  await expectToast(page, 'Instance stop timeout updated')
  await expect(timeout).toHaveValue('0')
  await expect(save).toBeDisabled()
})

test('stop timeout is bounded', async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db1/settings')

  const card = shutdownCard(page)
  const timeout = stopTimeout(page)
  const save = card.getByRole('button', { name: 'Save' })

  await fillNumberInput(timeout, '901')
  await expect(card.getByText('Can be at most 900 seconds')).toBeVisible()
  await expect(save).toBeDisabled()

  await fillNumberInput(timeout, '900')
  await expect(save).toBeEnabled()
})

test('saving auto-restart keeps the stop timeout', async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db1/settings')
  await fillNumberInput(stopTimeout(page), '30')
  await shutdownCard(page).getByRole('button', { name: 'Save' }).click()
  await expectToast(page, 'Instance stop timeout updated')

  const autoRestart = page.getByRole('form', { name: 'Auto-restart' })
  await autoRestart.getByRole('button', { name: 'Policy' }).click()
  await page.getByRole('option', { name: 'Never' }).click()
  await autoRestart.getByRole('button', { name: 'Save' }).click()
  await expectToast(page, 'Instance auto-restart policy updated')

  await page.getByRole('tab', { name: 'Storage' }).click()
  await page.getByRole('tab', { name: 'Settings' }).click()
  await expect(stopTimeout(page)).toHaveValue('30')
})

test('resizing keeps the stop timeout', async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db-stopped/settings')
  await fillNumberInput(stopTimeout(page), '45')
  await shutdownCard(page).getByRole('button', { name: 'Save' }).click()
  await expectToast(page, 'Instance stop timeout updated')

  await page.getByRole('button', { name: 'Instance actions' }).click()
  await page.getByRole('menuitem', { name: 'Resize' }).click()
  const resizeModal = page.getByRole('dialog', { name: 'Resize instance' })
  await fillNumberInput(resizeModal.getByRole('textbox', { name: 'vCPUs' }), '6')
  await resizeModal.getByRole('button', { name: 'Resize' }).click()
  await expect(resizeModal).toBeHidden()
  await expect(page.getByText('6 vCPUs')).toBeVisible()

  await page.getByRole('tab', { name: 'Storage' }).click()
  await page.getByRole('tab', { name: 'Settings' }).click()
  await expect(stopTimeout(page)).toHaveValue('45')
})

test('Stop becomes Force stop while a power button shutdown is pending', async ({
  page,
}) => {
  await page.goto('/projects/mock-project/instances')
  await expectInstanceState(page, 'db2', 'running')

  // a running instance only gets the plain stop that follows its policy
  await clickRowActions(page, 'db2')
  await expect(page.getByRole('menuitem', { name: 'Force stop' })).toBeHidden()
  await page.getByRole('menuitem', { name: 'Stop', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'Stop instance' })
  await expect(modal).toContainText('power button signal')
  await expect(modal).toContainText('after 300 seconds')
  await modal.getByRole('button', { name: 'Confirm' }).click()
  await expectToast(page, 'Stopping instance db2')

  // the power button shutdown leaves the instance stopping for a while, and
  // Stop turns into Force stop to cut it short
  await expectInstanceState(page, 'db2', 'stopping')
  await clickRowActions(page, 'db2')
  await expect(page.getByRole('menuitem', { name: 'Stop', exact: true })).toBeHidden()
  await page.getByRole('menuitem', { name: 'Force stop' }).click()
  const forceModal = page.getByRole('dialog', { name: 'Force stop instance' })
  await expect(forceModal).toContainText('power will be cut immediately')
  await forceModal.getByRole('button', { name: 'Confirm' }).click()
  await expectToast(page, 'Force stopping instance db2')

  // the mock stops a forced instance in 3s, well under the 10s power button
  // delay, so seeing stopped within the default timeout shows force applied
  await expectInstanceState(page, 'db2', 'stopped')
})

test('Reboot becomes Force reboot while a power button reboot is pending', async ({
  page,
}) => {
  await page.goto('/projects/mock-project/instances')
  await expectInstanceState(page, 'db2', 'running')

  await clickRowActions(page, 'db2')
  await expect(page.getByRole('menuitem', { name: 'Force reboot' })).toBeHidden()
  await page.getByRole('menuitem', { name: 'Reboot', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'Reboot instance' })
  await expect(modal).toContainText('after 300 seconds')
  await modal.getByRole('button', { name: 'Confirm' }).click()
  await expectToast(page, 'Rebooting instance db2')

  await expectInstanceState(page, 'db2', 'rebooting')
  await clickRowActions(page, 'db2')
  await expect(page.getByRole('menuitem', { name: 'Reboot', exact: true })).toBeHidden()
  await page.getByRole('menuitem', { name: 'Force reboot' }).click()
  const forceModal = page.getByRole('dialog', { name: 'Force reboot instance' })
  await expect(forceModal).toContainText('reset immediately')
  await forceModal.getByRole('button', { name: 'Confirm' }).click()
  await expectToast(page, 'Force rebooting instance db2')

  // as with force stop, the mock finishes a forced reboot in 3s, well under
  // the 10s power button delay
  await expectInstanceState(page, 'db2', 'running')
})

test('instances with no stop timeout never offer force stop', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  await expectInstanceState(page, 'db1', 'running')

  await clickRowActions(page, 'db1')
  await expect(page.getByRole('menuitem', { name: 'Stop', exact: true })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Force stop' })).toBeHidden()
  await page.keyboard.press('Escape')

  // and the stop confirmation doesn't mention the power button
  await clickRowActions(page, 'db1')
  await page.getByRole('menuitem', { name: 'Stop', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Stop instance' })).not.toContainText(
    'power button'
  )
})

test('create an instance with a stop timeout', async ({ page }) => {
  await page.goto('/projects/mock-project/instances-new')

  const instanceName = 'graceful-instance'
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(instanceName)
  await page.getByRole('textbox', { name: 'Disk name' }).fill('graceful-boot')
  await page.getByRole('tab', { name: 'Project images' }).click()
  await page.getByPlaceholder('Select a project image', { exact: true }).click()
  await page.getByRole('option', { name: 'image-3' }).click()

  await fillNumberInput(page.getByRole('textbox', { name: 'Stop timeout' }), '90')

  await page.getByRole('button', { name: 'Create instance' }).click()
  await expect(page).toHaveURL(`/projects/mock-project/instances/${instanceName}/storage`)

  await page.getByRole('tab', { name: 'Settings' }).click()
  await expect(stopTimeout(page)).toHaveValue('90')
})
