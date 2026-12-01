/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

/**
 * Tests for IP pool selection forms under different silo configurations:
 * - myriad silo: v4-only default pool (user: Aryeh Kosman)
 * - thrax silo: v6-only default pool (user: Elizabeth Anscombe)
 * - pelerines silo: no default pools (user: Theodor Adorno)
 * - no-pools silo: no IP pools (user: Antonio Gramsci)
 */

import { floatingIp, floatingIpKosman } from '@oxide/api-mocks'

import {
  clickRowAction,
  closeToast,
  expect,
  expectRowVisible,
  getPageAsUser,
  test,
} from './utils'

test.describe('IP pool configuration: myriad silo (v4-only default)', () => {
  test('instance create form shows IPv4 default pool preselected', async ({ browser }) => {
    const page = await getPageAsUser(browser, 'Aryeh Kosman')
    await page.goto('/projects/kosman-project/instances-new')

    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('test-instance')

    // Select a silo image for boot disk
    await page.getByRole('tab', { name: 'Silo images' }).click()
    await page.getByPlaceholder('Select a silo image', { exact: true }).click()
    await page.getByRole('option', { name: 'ubuntu-22-04' }).click()

    // Verify IPv4 ephemeral IP checkbox is checked by default
    const v4Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv4 address',
    })
    const v6Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv6 address',
    })

    await expect(v4Checkbox).toBeVisible()
    await expect(v4Checkbox).toBeChecked()
    // v6 checkbox should be visible but not checked (no v6 default in myriad silo)
    await expect(v6Checkbox).toBeVisible()
    await expect(v6Checkbox).not.toBeChecked()
    await expect(v6Checkbox).toBeDisabled()
    await v6Checkbox.hover()
    await expect(
      page.getByRole('tooltip').getByText('No IPv6 pools available')
    ).toBeVisible()

    // IPv4 pool dropdown should be visible with default pool preselected
    const v4PoolDropdown = page.getByLabel('IPv4 pool')
    await expect(v4PoolDropdown).toBeVisible()
    await expect(v4PoolDropdown).toContainText('ip-pool-1')

    // Open dropdown to verify available options (only v4 pools should be available)
    await v4PoolDropdown.click()
    await expect(page.getByRole('option', { name: 'ip-pool-1' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'ip-pool-3' })).toBeVisible()
  })

  test('floating IP create form shows IPv4 default pool preselected', async ({
    browser,
  }) => {
    const page = await getPageAsUser(browser, 'Aryeh Kosman')
    await page.goto('/projects/kosman-project/floating-ips-new')

    // Pool dropdown should show IPv4 default pool
    const poolDropdown = page.getByLabel('Pool', { exact: true })
    await expect(poolDropdown).toContainText('ip-pool-1')
  })

  test('can create instance with v4-only default pool', async ({ browser }) => {
    const page = await getPageAsUser(browser, 'Aryeh Kosman')
    await page.goto('/projects/kosman-project/instances-new')

    const instanceName = 'v4-silo-instance'
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(instanceName)

    // Select a silo image for boot disk
    await page.getByRole('tab', { name: 'Silo images' }).click()
    await page.getByPlaceholder('Select a silo image', { exact: true }).click()
    await page.getByRole('option', { name: 'ubuntu-22-04' }).click()

    // Verify ephemeral IP defaults
    const v4Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv4 address',
    })
    await expect(v4Checkbox).toBeChecked()
    await expect(page.getByLabel('IPv4 pool')).toContainText('ip-pool-1')

    // Create instance
    await page.getByRole('button', { name: 'Create instance' }).click()
    await closeToast(page)
    await expect(page).toHaveURL(
      `/projects/kosman-project/instances/${instanceName}/storage`
    )

    // Navigate to networking tab and verify ephemeral IP
    await page.getByRole('tab', { name: 'Networking' }).click()
    const externalIpTable = page.getByRole('table', { name: 'External IPs' })
    await expectRowVisible(externalIpTable, {
      Kind: 'ephemeral',
      Version: 'v4',
      'IP pool': 'ip-pool-1',
    })
  })

  test('can detach and reattach ephemeral IP', async ({ browser }) => {
    const page = await getPageAsUser(browser, 'Aryeh Kosman')
    await page.goto('/projects/kosman-project/instances-new')

    // Create instance with default ephemeral IP
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('v4-ephemeral-test')
    await page.getByRole('tab', { name: 'Silo images' }).click()
    await page.getByPlaceholder('Select a silo image', { exact: true }).click()
    await page.getByRole('option', { name: 'ubuntu-22-04' }).click()
    await page.getByRole('button', { name: 'Create instance' }).click()
    await closeToast(page)
    await expect(page).toHaveURL(/\/instances\/v4-ephemeral-test/)

    await page.getByRole('tab', { name: 'Networking' }).click()
    const externalIpTable = page.getByRole('table', { name: 'External IPs' })
    const ephemeralCell = externalIpTable.getByRole('cell', { name: 'ephemeral' })
    const attachEphemeralIpButton = page.getByRole('button', {
      name: 'Attach ephemeral IP',
    })

    // Verify ephemeral IP is present and attach button is disabled
    await expect(ephemeralCell).toBeVisible()
    await expect(attachEphemeralIpButton).toBeDisabled()

    // Detach the ephemeral IP
    await clickRowAction(page, 'ephemeral', 'Detach')
    await page.getByRole('button', { name: 'Confirm' }).click()
    await expect(ephemeralCell).toBeHidden()
    await expect(attachEphemeralIpButton).toBeEnabled()

    // Reattach — ip-pool-1 should be preselected as the only v4 default
    await attachEphemeralIpButton.click()
    const modal = page.getByRole('dialog', { name: 'Attach ephemeral IP' })
    await expect(modal).toBeVisible()
    await expect(page.getByRole('dialog').getByLabel('Pool')).toContainText('ip-pool-1')

    // Verify v6 pools are not available
    await page.getByRole('dialog').getByLabel('Pool').click()
    await expect(page.getByRole('option', { name: 'ip-pool-1' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'ip-pool-3' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'ip-pool-2' })).toBeHidden()
    await expect(page.getByRole('option', { name: 'ip-pool-4' })).toBeHidden()

    // Select ip-pool-1 (close dropdown first) and attach
    await page.getByRole('option', { name: 'ip-pool-1' }).click()
    await page.getByRole('button', { name: 'Attach', exact: true }).click()
    await expect(modal).toBeHidden()

    await expectRowVisible(externalIpTable, {
      Kind: 'ephemeral',
      Version: 'v4',
      'IP pool': 'ip-pool-1',
    })
    await expect(attachEphemeralIpButton).toBeDisabled()
  })

  test('can attach floating IP', async ({ browser }) => {
    const page = await getPageAsUser(browser, 'Aryeh Kosman')
    await page.goto('/projects/kosman-project/instances-new')

    // Create instance
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('v4-floating-test')
    await page.getByRole('tab', { name: 'Silo images' }).click()
    await page.getByPlaceholder('Select a silo image', { exact: true }).click()
    await page.getByRole('option', { name: 'ubuntu-22-04' }).click()
    await page.getByRole('button', { name: 'Create instance' }).click()
    await closeToast(page)
    await expect(page).toHaveURL(/\/instances\/v4-floating-test/)

    await page.getByRole('tab', { name: 'Networking' }).click()
    const externalIpTable = page.getByRole('table', { name: 'External IPs' })

    // Attach the pre-seeded v4 floating IP
    const attachFloatingIpButton = page.getByRole('button', { name: 'Attach floating IP' })
    await attachFloatingIpButton.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('Floating IP').click()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await dialog.getByRole('button', { name: 'Attach' }).click()
    await expect(dialog).toBeHidden()

    await expectRowVisible(externalIpTable, {
      name: floatingIpKosman.name,
      Kind: 'floating',
    })

    // No more floating IPs available, button should be disabled
    await expect(attachFloatingIpButton).toBeDisabled()
  })
})

test.describe('IP pool configuration: thrax silo (v6-only default)', () => {
  test('instance create form shows IPv6 default pool preselected', async ({ browser }) => {
    const page = await getPageAsUser(browser, 'Elizabeth Anscombe')
    await page.goto('/projects/anscombe-project/instances-new')

    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('test-instance')

    // Select a silo image for boot disk
    await page.getByRole('tab', { name: 'Silo images' }).click()
    await page.getByPlaceholder('Select a silo image', { exact: true }).click()
    await page.getByRole('option', { name: 'ubuntu-22-04' }).click()

    // Verify IPv6 ephemeral IP checkbox is checked by default
    const v4Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv4 address',
    })
    const v6Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv6 address',
    })

    // v4 checkbox should be visible but not checked (no v4 default in thrax silo)
    await expect(v4Checkbox).toBeVisible()
    await expect(v4Checkbox).not.toBeChecked()
    await expect(v4Checkbox).toBeDisabled()
    await v4Checkbox.hover()
    await expect(
      page.getByRole('tooltip').getByText('No IPv4 pools available')
    ).toBeVisible()
    await expect(v6Checkbox).toBeVisible()
    await expect(v6Checkbox).toBeChecked()

    // IPv6 pool dropdown should be visible with default pool preselected
    const v6PoolDropdown = page.getByLabel('IPv6 pool')
    await expect(v6PoolDropdown).toBeVisible()
    await expect(v6PoolDropdown).toContainText('ip-pool-2')

    // Open dropdown to verify available options (only v6 pools should be available)
    await v6PoolDropdown.click()
    await expect(page.getByRole('option', { name: 'ip-pool-2' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'ip-pool-4' })).toBeVisible()
  })

  test('floating IP create form shows IPv6 default pool preselected', async ({
    browser,
  }) => {
    const page = await getPageAsUser(browser, 'Elizabeth Anscombe')
    await page.goto('/projects/anscombe-project/floating-ips-new')

    // Pool dropdown should show IPv6 default pool
    const poolDropdown = page.getByLabel('Pool', { exact: true })
    await expect(poolDropdown).toContainText('ip-pool-2')
  })
})

test.describe('IP pool configuration: pelerines silo (no defaults)', () => {
  test('instance create form handles missing default pool gracefully', async ({
    browser,
  }) => {
    const page = await getPageAsUser(browser, 'Theodor Adorno')
    await page.goto('/projects/adorno-project/instances-new')

    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('test-instance')

    // Select a silo image for boot disk
    await page.getByRole('tab', { name: 'Silo images' }).click()
    await page.getByPlaceholder('Select a silo image', { exact: true }).click()
    await page.getByRole('option', { name: 'ubuntu-22-04' }).click()

    // Verify ephemeral IP checkboxes are not checked by default (no defaults in pelerines silo)
    const v4Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv4 address',
    })
    const v6Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv6 address',
    })

    await expect(v4Checkbox).toBeVisible()
    await expect(v4Checkbox).not.toBeChecked()
    await expect(v6Checkbox).toBeVisible()
    await expect(v6Checkbox).not.toBeChecked()

    // Pool dropdowns should not be shown unless ephemeral IPs are enabled
    const v4PoolDropdown = page.getByLabel('IPv4 pool')
    await expect(v4PoolDropdown).toBeHidden()

    // Enabling IPv4 ephemeral IP should show pool dropdown
    await v4Checkbox.click()
    await expect(v4Checkbox).toBeChecked()
    await expect(v4PoolDropdown).toBeVisible()

    // Open dropdown to verify available options
    await v4PoolDropdown.click()
    // Both pools are linked to this silo but neither is default
    await expect(page.getByRole('option', { name: 'ip-pool-1' })).toBeVisible()
  })

  test('submitting with ephemeral IP checked but no pool selected is blocked', async ({
    browser,
  }) => {
    const page = await getPageAsUser(browser, 'Theodor Adorno')
    await page.goto('/projects/adorno-project/instances-new')

    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('no-pool-test')

    // Select a silo image for boot disk
    await page.getByRole('tab', { name: 'Silo images' }).click()
    await page.getByPlaceholder('Select a silo image', { exact: true }).click()
    await page.getByRole('option', { name: 'ubuntu-22-04' }).click()

    // Check the v4 ephemeral IP checkbox — no default pool will be pre-selected
    // because pelerines has no default pools
    const v4Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv4 address',
    })
    await v4Checkbox.click()
    await expect(v4Checkbox).toBeChecked()

    // Verify no pool is selected
    const v4PoolDropdown = page.getByLabel('IPv4 pool')
    await expect(v4PoolDropdown).toBeVisible()
    await expect(v4PoolDropdown).toContainText('Select a pool')

    // Try to submit — pool is required when checkbox is checked, so form
    // validation should prevent the request from being sent
    await page.getByRole('button', { name: 'Create instance' }).click()

    // RHF required validation should show an error on the pool field
    await expect(
      page.locator('#create-instance-form').getByText('IPv4 pool is required')
    ).toBeVisible()

    // Should still be on the create page
    await expect(page).toHaveURL('/projects/adorno-project/instances-new')

    // Now select a pool and verify the form submits successfully
    await v4PoolDropdown.click()
    await page.getByRole('option', { name: 'ip-pool-1' }).click()
    await page.getByRole('button', { name: 'Create instance' }).click()
    await expect(page).toHaveURL(/\/instances\/no-pool-test/)
  })

  test('submitting with IPv6 ephemeral IP checked but no pool selected is blocked', async ({
    browser,
  }) => {
    const page = await getPageAsUser(browser, 'Theodor Adorno')
    await page.goto('/projects/adorno-project/instances-new')

    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('no-v6-pool-test')

    // Select a silo image for boot disk
    await page.getByRole('tab', { name: 'Silo images' }).click()
    await page.getByPlaceholder('Select a silo image', { exact: true }).click()
    await page.getByRole('option', { name: 'ubuntu-22-04' }).click()

    // Check the v6 ephemeral IP checkbox — no default pool will be pre-selected
    // because pelerines has no default pools
    const v6Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv6 address',
    })
    await v6Checkbox.click()
    await expect(v6Checkbox).toBeChecked()

    // Verify no pool is selected
    const v6PoolDropdown = page.getByLabel('IPv6 pool')
    await expect(v6PoolDropdown).toBeVisible()
    await expect(v6PoolDropdown).toContainText('Select a pool')

    // Try to submit — pool is required when checkbox is checked, so form
    // validation should prevent the request from being sent
    await page.getByRole('button', { name: 'Create instance' }).click()

    // RHF required validation should show an error on the pool field
    await expect(
      page.locator('#create-instance-form').getByText('IPv6 pool is required')
    ).toBeVisible()

    // Should still be on the create page
    await expect(page).toHaveURL('/projects/adorno-project/instances-new')

    // Now select a pool and verify the form submits successfully
    await v6PoolDropdown.click()
    await page.getByRole('option', { name: 'ip-pool-2' }).click()
    await page.getByRole('button', { name: 'Create instance' }).click()
    await expect(page).toHaveURL(/\/instances\/no-v6-pool-test/)
  })

  test('floating IP create form handles missing default pool gracefully', async ({
    browser,
  }) => {
    const page = await getPageAsUser(browser, 'Theodor Adorno')
    await page.goto('/projects/adorno-project/floating-ips-new')

    // User should be able to select from available pools
    const poolDropdown = page.getByLabel('Pool', { exact: true })
    await poolDropdown.click()
    await expect(page.getByRole('option', { name: 'ip-pool-1' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'ip-pool-2' })).toBeVisible()
  })
})

test.describe('IP pool configuration: no-pools silo (no IP pools)', () => {
  test('instance create form disables ephemeral IP when no pools exist', async ({
    browser,
  }) => {
    const page = await getPageAsUser(browser, 'Antonio Gramsci')
    await page.goto('/projects/mock-project/instances-new')

    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('no-default-pool')

    await page.getByRole('tab', { name: 'Silo images' }).click()
    await page.getByPlaceholder('Select a silo image', { exact: true }).click()
    await page.getByRole('option', { name: 'ubuntu-22-04' }).click()

    const defaultRadio = page.getByRole('radio', { name: 'Default' })
    await expect(defaultRadio).toBeChecked()

    // When there are no pools, both checkboxes should be visible but disabled
    const v4Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv4 address',
    })
    const v6Checkbox = page.getByRole('checkbox', {
      name: 'Allocate IPv6 address',
    })
    await expect(v4Checkbox).toBeVisible()
    await expect(v4Checkbox).toBeDisabled()
    await expect(v6Checkbox).toBeVisible()
    await expect(v6Checkbox).toBeDisabled()

    const attachFloatingIpButton = page.getByRole('button', { name: 'Attach floating IP' })
    const dialog = page.getByRole('dialog')
    const selectFloatingIpButton = dialog.getByRole('button', { name: 'Floating IP' })
    const rootbeerFloatOption = page.getByRole('option', { name: floatingIp.name })
    const attachButton = dialog.getByRole('button', { name: 'Attach', exact: true })

    await attachFloatingIpButton.click()
    await selectFloatingIpButton.click()
    await rootbeerFloatOption.click()
    await attachButton.click()
    await expectRowVisible(page.getByRole('table', { name: 'Floating IPs' }), {
      Name: floatingIp.name,
      IP: floatingIp.ip,
    })

    await page.getByRole('button', { name: 'Create instance' }).click()
    await expect(
      page.getByText('Not found: default IP pool for current silo')
    ).toBeVisible()
    await expectRowVisible(page.getByRole('table', { name: 'Floating IPs' }), {
      Name: floatingIp.name,
      IP: floatingIp.ip,
    })
  })
})
