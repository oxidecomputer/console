/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import {
  addTlsCert,
  clickRowAction,
  clipboardText,
  closeToast,
  expect,
  expectRowVisible,
  getPageAsUser,
  test,
} from './utils'

// not trying to get elaborate here. just make sure the pages load, which
// exercises the loader prefetches and invariant checks

test.describe('System utilization', () => {
  test('Works for fleet viewer', async ({ page }) => {
    await page.goto('/system/utilization')

    await expect(page.getByRole('heading', { name: 'Utilization' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Memory' })).toContainText(
      'Provisioned416 GiB'
    )

    await expect(page.getByText('Provisioned / Quota')).toBeVisible()

    const table = page.getByRole('table')
    await expectRowVisible(table, {
      CPU: '20',
      Storage: '2.7 TiB',
      Memory: '66 GiB',
      Silo: 'maze-war',
    })
    await expectRowVisible(table, {
      CPU: '26',
      Storage: '7 TiB',
      Memory: '350 GiB',
      Silo: 'myriad',
    })

    await page.getByRole('tab', { name: 'Metrics' }).click()
  })

  test('can copy silo ID', async ({ page, browserName }) => {
    test.skip(
      browserName === 'webkit',
      'navigator.clipboard.readText() is forbidden in Safari.'
    )
    await page.goto('/system/utilization')
    await clickRowAction(page, 'maze-war', 'Copy silo ID')
    expect(await clipboardText(page)).toEqual('6d3a9c06-475e-4f75-b272-c0d0e3f980fa')
  })

  test('can edit quotas', async ({ page }) => {
    await page.goto('/system/utilization')

    const table = page.getByRole('table')
    // CPU here is the available column, i.e., quota (50) minus provisioned (30)
    await expectRowVisible(table, { Silo: 'maze-war', CPU: '20' })

    await clickRowAction(page, 'maze-war', 'Edit quotas')

    const sideModal = page.getByRole('dialog', { name: 'Edit quotas' })
    await expect(sideModal).toBeVisible()
    await expect(sideModal.getByRole('heading', { name: 'maze-war' })).toBeVisible()

    // provisioned amounts show under each input
    await expect(sideModal.getByText('Provisioned: 30 vCPUs')).toBeVisible()
    await expect(sideModal.getByText('Provisioned: 234 GiB')).toBeVisible()
    await expect(sideModal.getByText('Provisioned: 4,403.2 GiB')).toBeVisible()

    await expect(
      sideModal.getByRole('link', { name: 'Resource Management' })
    ).toHaveAttribute(
      'href',
      'https://docs.oxide.computer/guides/operator/resource-management'
    )

    const cpus = sideModal.getByRole('textbox', { name: 'CPU' })
    await expect(cpus).toHaveValue('50')
    await cpus.fill('60')
    await sideModal.getByRole('button', { name: 'Update quotas' }).click()

    await expect(sideModal).toBeHidden()
    await closeToast(page)

    await expectRowVisible(table, { Silo: 'maze-war', CPU: '30' })
  })

  test('does not appear for dev user', async ({ browser }) => {
    const page = await getPageAsUser(browser, 'Hans Jonas')
    await page.goto('/system/utilization')
    await expect(page.getByText('Page not found')).toBeVisible()
  })

  test('zero over zero', async ({ page }) => {
    // easiest way to test this is to create a silo with zero quotas and delete
    // all other silos so it's the only one shown on system utilization.
    // Otherwise we'd have to create a user in the silo to see the utilization
    // inside the silo

    await page.goto('/system/silos-new')
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('all-zeros')
    // don't need to set silo values, they're zero by default

    // but do need to add a tls cert
    await addTlsCert(page)

    await page.getByRole('button', { name: 'Create silo' }).click()

    await closeToast(page)

    // delete every silo except all-zeros so it's the only one contributing
    const confirm = page.getByRole('button', { name: 'Confirm' })
    const table = page.getByRole('table')
    const siloLinks = table.getByRole('link')
    const names = await siloLinks.allTextContents()
    for (const name of names) {
      if (name === 'all-zeros') continue
      await clickRowAction(page, name, 'Delete')
      await confirm.click()
      // The open modal hides the table from the accessibility tree, so the
      // link check alone would pass before the delete lands. The list refetch
      // would then shift rows under the next row's menu as we click it.
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(table.getByRole('link', { name })).toBeHidden()
    }

    await page.getByRole('link', { name: 'Utilization' }).click()

    // all three capacity bars are zeroed out
    await expect(page.getByText('—%')).toHaveCount(3)
    await expect(page.getByText('NaN')).toBeHidden()

    await expectRowVisible(page.getByRole('table'), {
      Silo: 'all-zeros',
      CPU: '0',
      Memory: '0 GiB',
      Storage: '0 TiB',
    })
  })
})

test.describe('Silo utilization', () => {
  test('works for fleet viewer', async ({ page }) => {
    await page.goto('/utilization')
    await expect(page.getByRole('heading', { name: 'Utilization' })).toBeVisible()
    // Capacity bars are showing up
    await expect(page.getByRole('region', { name: 'Memory' })).toContainText(
      'Provisioned234 GiBAvailable66 GiB'
    )
  })

  test('works for dev user', async ({ browser }) => {
    const page = await getPageAsUser(browser, 'Hans Jonas')
    await page.goto('/utilization')
    await expect(page.getByRole('heading', { name: 'Utilization' })).toBeVisible()
    // Capacity bars are showing up
    await expect(page.getByRole('region', { name: 'Memory' })).toContainText(
      'Provisioned234 GiBAvailable66 GiB'
    )
  })
})

// TODO: it would be nice to test that actual data shows up in the graphs and
// the date range picker works as expected, but it's hard to do asserts about
// the graphs because they're big SVGs, the data coming from MSW is randomized,
// and the time ranges move with the current time. Will think about it.
