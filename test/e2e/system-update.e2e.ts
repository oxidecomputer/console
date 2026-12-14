/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { clipboardText, expect, expectToast, getPageAsUser, test } from './utils'

test('Update status displays correctly', async ({ page }) => {
  await page.goto('/system/update')

  await expect(page.getByRole('heading', { name: 'System Update' })).toBeVisible()

  // Verify target release is 17.0.0 in the properties table
  await expect(page.getByLabel('Properties table')).toContainText('17.0.0')

  await expect(page.getByText('Progress')).toBeVisible()

  await expect(page.getByText('60%')).toBeVisible() // 12/20 = 60%
  await expect(page.getByText('(12 of 20)')).toBeVisible()

  await expect(page.getByText('Suspended No')).toBeVisible()

  // summary of what the update system is doing right now
  await expect(page.getByLabel('Properties table')).toContainText(
    'Evacuating instances from sled c2519937-44a4-493b-9b38-5c337c597d08'
  )

  await expect(page.getByLabel('Properties table')).toContainText(
    'waiting for ledgered sled config generation to be 3 (currently 2)'
  )

  await expect(page.getByText('Releases')).toBeVisible()

  await expect(page.getByText('rack-18.0.0.zip')).toBeVisible()
  await expect(page.getByText('rack-17.0.0.zip')).toBeVisible()
  await expect(page.getByText('rack-16.0.0.zip')).toBeVisible()

  // Verify the Target badge is specifically on the 17.0.0 entry
  const release17 = page.getByRole('listitem').filter({ hasText: '17.0.0' })
  await expect(release17.getByText('Target')).toBeVisible()

  // Verify the badge is NOT on the 18.0.0 entry
  const release18 = page.getByRole('listitem').filter({ hasText: '18.0.0' })
  await expect(release18.getByText('Target')).toBeHidden()
})

test('Copy status report', async ({ page, browserName }) => {
  test.skip(
    browserName === 'webkit',
    'navigator.clipboard.readText() is forbidden in Safari.'
  )
  await page.goto('/system/update')

  // the button is next to the support details but copies the rest too
  await page.getByRole('button', { name: 'Copy status report' }).click()

  const report = await clipboardText(page)
  expect(report).toContain('Target release: 17.0.0 (set 2024-02-25T10:00:00.000Z)')
  expect(report).toContain('Progress: 60% (12 of 20 components)')
  expect(report).toContain('Status: waiting_for_update')
  expect(report).toContain(
    'Support details: waiting for ledgered sled config generation to be 3 (currently 2)'
  )
})

test('Long support details wrap and scroll on a narrow screen', async ({ browser }) => {
  const page = await getPageAsUser(browser, 'Hannah Arendt', ['plannerError'])
  await page.goto('/system/update')

  const table = page.getByLabel('Properties table')
  await expect(table).toContainText('Unknown: error determining next steps')
  const details = table.getByRole('region', { name: 'Support details' })
  await expect(details).toContainText('TransactionAbortedError(ABORT_REASON_CLIENT_REJECT)')
  const overflow = () =>
    details.evaluate((el) => ({
      horizontal: el.scrollWidth > el.clientWidth,
      vertical: el.scrollHeight > el.clientHeight,
    }))
  await expect.poll(overflow).toEqual({ horizontal: false, vertical: false })

  await page.setViewportSize({ width: 320, height: 640 })
  await expect.poll(overflow).toEqual({ horizontal: false, vertical: true })
  await details.press('PageDown')
  await expect.poll(() => details.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
})

test('No support details row without details', async ({ browser }) => {
  const page = await getPageAsUser(browser, 'Hannah Arendt', ['updateIdle'])
  await page.goto('/system/update')

  const table = page.getByLabel('Properties table')
  await expect(table).toContainText('Idle (no changes needed)')
  await expect(table.getByText('Support details')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Copy status report' })).toBeHidden()
})

test('Set target release', async ({ page }) => {
  await page.goto('/system/update')

  await expect(page.getByText('Releases')).toBeVisible()

  // Verify initial state: 17.0.0 is the target
  await expect(page.getByLabel('Properties table')).toContainText('17.0.0')

  const release17 = page.getByRole('listitem').filter({ hasText: '17.0.0' })
  await expect(release17.getByText('Target')).toBeVisible()

  // Current target (17.0.0) should be disabled
  await page.getByRole('button', { name: '17.0.0 actions' }).click()
  const disabledItem = page.getByRole('menuitem', { name: 'Set as target release' })
  await expect(disabledItem).toBeDisabled()
  await disabledItem.hover()
  await expect(page.getByRole('tooltip').getByText('Already set as target')).toBeVisible()
  await page.keyboard.press('Escape')

  // Upgrade to 18.0.0
  await page.getByRole('button', { name: '18.0.0 actions' }).click()
  await page.getByRole('menuitem', { name: 'Set as target release' }).click()

  const modal = page.getByRole('dialog', { name: 'Set target release' })
  await expect(modal).toBeVisible()
  await expect(
    modal.getByText('Are you sure you want to set 18.0.0 as the target release?')
  ).toBeVisible()
  // no support-required warning when contact_support is false
  await expect(modal.getByText('strongly discouraged')).toBeHidden()

  await page.getByRole('button', { name: 'Confirm' }).click()

  await expectToast(page, 'Target release updated')

  // Verify the target release updated in the properties table
  await expect(page.getByLabel('Properties table')).toContainText('18.0.0')

  // Verify the badge moved from 17.0.0 to 18.0.0
  await expect(release17.getByText('Target')).toBeHidden()

  const release18 = page.getByRole('listitem').filter({ hasText: '18.0.0' })
  await expect(release18.getByText('Target')).toBeVisible()

  // Set target on 17 should still be disabled, but now for a different reason
  await page.getByRole('button', { name: '17.0.0 actions' }).click()
  const setTargetItem = page.getByRole('menuitem', { name: 'Set as target release' })
  await expect(setTargetItem).toBeDisabled()
  await setTargetItem.hover()
  await expect(
    page.getByRole('tooltip').getByText('Cannot set older release as target')
  ).toBeVisible()
})

test('Cannot downgrade to older release', async ({ page }) => {
  await page.goto('/system/update')

  // Verify initial state: 17.0.0 is the target
  await expect(page.getByLabel('Properties table')).toContainText('17.0.0')

  const release17 = page.getByRole('listitem').filter({ hasText: '17.0.0' })
  await expect(release17.getByText('Target')).toBeVisible()

  // Try to downgrade to 16.0.0 - button should be disabled
  await page.getByRole('button', { name: '16.0.0 actions' }).click()
  const setTargetItem = page.getByRole('menuitem', { name: 'Set as target release' })
  await expect(setTargetItem).toBeDisabled()
  await setTargetItem.hover()
  await expect(
    page.getByRole('tooltip').getByText('Cannot set older release as target')
  ).toBeVisible()

  // Verify the target release has NOT changed - still 17.0.0
  await expect(page.getByLabel('Properties table')).toContainText('17.0.0')
  await expect(release17.getByText('Target')).toBeVisible()

  const release16 = page.getByRole('listitem').filter({ hasText: '16.0.0' })
  await expect(release16.getByText('Target')).toBeHidden()
})

test('Support required warning in set target confirmation', async ({ browser }) => {
  // The contact-support flag makes systemUpdateStatus report support is needed
  // (see mockFlags). Hannah Arendt is a fleet admin, so she can also open the
  // set-target confirmation.
  const page = await getPageAsUser(browser, 'Hannah Arendt', ['contactSupport'])
  await page.goto('/system/update')

  // the support-required banner is shown on the page
  await expect(page.getByText('Support required')).toBeVisible()

  // opening the set-target confirmation surfaces the strong warning
  await page.getByRole('button', { name: '18.0.0 actions' }).click()
  await page.getByRole('menuitem', { name: 'Set as target release' }).click()

  const modal = page.getByRole('dialog', { name: 'Set target release' })
  await expect(modal).toBeVisible()
  await expect(modal.getByText(/require Oxide support to resolve/)).toBeVisible()
  await expect(modal.getByText('strongly discouraged')).toBeVisible()

  // dismiss without setting the target
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(modal).toBeHidden()
})

test('Fleet viewer cannot set target release', async ({ browser }) => {
  const page = await getPageAsUser(browser, 'Jane Austen')
  await page.goto('/system/update')

  // Verify initial state: 17.0.0 is the target
  await expect(page.getByLabel('Properties table')).toContainText('17.0.0')

  // Try to set 18.0.0 as target
  await page.getByRole('button', { name: '18.0.0 actions' }).click()
  await page.getByRole('menuitem', { name: 'Set as target release' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()

  // can't do it
  await expectToast(page, 'Action not authorized')

  // Verify the target release has NOT changed - still 17.0.0
  await expect(page.getByLabel('Properties table')).toContainText('17.0.0')

  const release17 = page.getByRole('listitem').filter({ hasText: '17.0.0' })
  await expect(release17.getByText('Target')).toBeVisible()

  const release18 = page.getByRole('listitem').filter({ hasText: '18.0.0' })
  await expect(release18.getByText('Target')).toBeHidden()
})
