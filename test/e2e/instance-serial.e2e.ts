/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { expect, test, type Page } from '@playwright/test'

import { clickRowAction, clickRowActions } from './utils'

test('serial console can connect while starting', async ({ page }) => {
  // create an instance
  await page.goto('/projects/mock-project/instances-new')
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('abc')
  await page.getByPlaceholder('Select a silo image').click()
  await page.getByRole('option', { name: 'ubuntu-22-04' }).click()

  await page.getByRole('button', { name: 'Create instance' }).click()

  // now go starting to its serial console page while it's starting up
  // don't check for URL before clicking because it takes too long, causing
  // us to miss the creating state
  await page.getByRole('tab', { name: 'Connect' }).click()
  await page.getByRole('main').getByRole('link', { name: 'Connect' }).click()

  // The message goes from creating to starting and then disappears once
  // the instance is running. skip the check for "creating" because it can
  // go by quickly
  await expect(page.getByText('Waiting for the instance to start')).toBeVisible()
  await expect(page.getByText('The instance is starting')).toBeVisible()
  await expect(page.getByText('The instance is')).toBeHidden()

  await testSerialConsole(page)
})

test('serial console for existing instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  await clickRowAction(page, 'db1', 'View serial console')
  await expect(page).toHaveURL('/projects/mock-project/instances/db1/serial-console')

  await page.goto('/projects/mock-project/instances/db1')
  await page.getByRole('button', { name: 'Instance actions' }).click()
  await page.getByRole('menuitem', { name: 'View serial console' }).click()
  await expect(page).toHaveURL('/projects/mock-project/instances/db1/serial-console')

  await testSerialConsole(page)
})

test('serial console links are disabled for a stopped instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  await clickRowActions(page, 'db-stopped')
  const menuItem = page.getByRole('menuitem', { name: 'View serial console' })
  await expect(menuItem).toBeDisabled()
  await menuItem.hover()
  await expect(page.getByRole('tooltip')).toHaveText(
    'The serial console is only available for running instances'
  )
  await page.keyboard.press('Escape')

  await page.getByRole('link', { name: 'db-stopped' }).click()
  await page.getByRole('button', { name: 'Instance actions' }).click()
  await expect(menuItem).toBeDisabled()
  await page.keyboard.press('Escape')

  await page.getByRole('tab', { name: 'Connect' }).click()
  const main = page.getByRole('main')
  const connectButton = main.getByRole('button', { name: 'Connect' })
  await expect(connectButton).toBeDisabled()
  await connectButton.hover()
  await expect(page.getByRole('tooltip')).toHaveText(
    'The serial console is only available for running instances'
  )
  await expect(main.getByRole('link', { name: 'Connect' })).toBeHidden()

  // the link comes back when the instance starts
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(main.getByRole('link', { name: 'Connect' })).toBeVisible()
})

// the serial console page waits for the instance to start and then connects
test('serial console link is enabled for a starting instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  await clickRowActions(page, 'not-there-yet')
  await expect(page.getByRole('menuitem', { name: 'View serial console' })).toBeEnabled()
})

async function testSerialConsole(page: Page) {
  const xterm = page.getByRole('application')
  const input = page.getByRole('textbox', { name: 'Terminal input' })

  // Wait for the boot log to finish so typed input does not interleave with it.
  await expect(xterm).toContainText('oxide-instance login:', { timeout: 15_000 })

  await input.focus()
  await expect(input).toBeFocused()

  await input.press('Enter')
  await input.pressSequentially('def')
  await expect(xterm).toContainText('def')
}
