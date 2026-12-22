/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import {
  clickRowAction,
  clickRowActions,
  closeToast,
  expect,
  expectRowVisible,
  fillNumberInput,
  test,
  type Page,
} from './utils'

const expectInstanceState = async (page: Page, instance: string, state: string) => {
  await expectRowVisible(page.getByRole('table'), {
    name: instance,
    state: expect.stringContaining(state),
  })
}

test('can delete a failed instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')

  await expect(page).toHaveTitle('Instances / mock-project / Projects / Oxide Console')

  const cell = page.getByRole('cell', { name: 'you-fail' })
  await expect(cell).toBeVisible() // just to match hidden check at the end
  await expectInstanceState(page, 'you-fail', 'failed')

  await clickRowAction(page, 'you-fail', 'Delete')
  await page.getByRole('button', { name: 'Confirm' }).click()

  await expect(cell).toBeHidden() // bye
})

test('shows external IPs on the instances table', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  const table = page.getByRole('table')

  // db1 has a floating IP (123.4.56.5, sorted first) and an ephemeral one, so it
  // shows the first plus a +1 overflow
  await expectRowVisible(table, {
    name: 'db1',
    'External IPs': expect.stringMatching(/123\.4\.56\.5.*\+1/),
  })
  // only the leading IP is copyable; the overflow IPs live in the tooltip
  await expect(
    table.getByRole('row', { name: 'db1' }).getByRole('button', { name: 'Click to copy' })
  ).toHaveCount(1)
  // hovering the +1 reveals the other external IP in a tooltip
  await table.getByRole('row', { name: 'db1' }).getByText('+1').hover()
  const tooltip = page.getByRole('tooltip')
  await expect(tooltip.getByText('Other external IPs')).toBeVisible()
  await expect(tooltip.getByText('123.4.56.0')).toBeVisible()

  // not-there-yet has three ephemeral IPs, so it shows the first plus a +2 overflow
  await expect(
    table.getByRole('row', { name: 'not-there-yet' }).getByText('+2')
  ).toBeVisible()

  // you-fail has only a SNAT IP, which is excluded, so the cell is empty
  await expectRowVisible(table, { name: 'you-fail', 'External IPs': '—' })

  // db3 is the 7th instance, so its IP prefetch is not awaited by the loader:
  // the cell renders a skeleton first and fills in when the query lands
  await expectRowVisible(table, { name: 'db3', 'External IPs': '123.4.56.7' })
})

test('can start a failed instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')

  // check the start button disabled message on a running instance
  await clickRowActions(page, 'db1')
  await page.getByRole('menuitem', { name: 'Start' }).hover()
  await expect(
    page.getByRole('tooltip').getByText('Only stopped or failed instances can be started')
  ).toBeVisible()
  await page.keyboard.press('Escape') // get out of the menu

  // now start the failed one
  await expectInstanceState(page, 'you-fail', 'failed')
  await clickRowAction(page, 'you-fail', 'Start')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expectInstanceState(page, 'you-fail', 'starting')
})

test('can stop a failed instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  await expect(page).toHaveTitle('Instances / mock-project / Projects / Oxide Console')
  await expectInstanceState(page, 'you-fail', 'failed')
  await clickRowAction(page, 'you-fail', 'Stop')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expectInstanceState(page, 'you-fail', 'stopping')
  await expectInstanceState(page, 'you-fail', 'stopped')
})

test('can stop and delete a running instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')

  await expectInstanceState(page, 'db1', 'running')
  const row = page.getByRole('row', { name: 'db1', exact: false })

  // can't delete, can stop
  await row.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeDisabled()
  await page.getByRole('menuitem', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()

  // polling makes it go stopping and then stopped
  await expectInstanceState(page, 'db1', 'stopping')
  await expectInstanceState(page, 'db1', 'stopped')

  // now delete
  await clickRowAction(page, 'db1', 'Delete')
  await page.getByRole('button', { name: 'Confirm' }).click()

  await expect(row).toBeHidden() // bye
})

test('can stop a starting instance, then start it again', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  await expect(page).toHaveTitle('Instances / mock-project / Projects / Oxide Console')

  await expectInstanceState(page, 'not-there-yet', 'starting')
  await clickRowAction(page, 'not-there-yet', 'Stop')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expectInstanceState(page, 'not-there-yet', 'stopping')
  await expectInstanceState(page, 'not-there-yet', 'stopped')

  await clickRowAction(page, 'not-there-yet', 'Start')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expectInstanceState(page, 'not-there-yet', 'starting')
  await expectInstanceState(page, 'not-there-yet', 'running')
})

test('can reboot a running instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  await expect(page).toHaveTitle('Instances / mock-project / Projects / Oxide Console')

  await expectInstanceState(page, 'db1', 'running')
  await clickRowAction(page, 'db1', 'Reboot')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expectInstanceState(page, 'db1', 'rebooting')
  await expectInstanceState(page, 'db1', 'running')
})

test('cannot reboot a failed instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  await expectInstanceState(page, 'you-fail', 'failed')
  await clickRowActions(page, 'you-fail')
  await expect(page.getByRole('menuitem', { name: 'Reboot' })).toBeDisabled()
})

test('cannot reboot a starting instance, or a stopped instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  await expectInstanceState(page, 'not-there-yet', 'starting')
  await clickRowActions(page, 'not-there-yet')
  await expect(page.getByRole('menuitem', { name: 'Reboot' })).toBeDisabled()
  // hit escape to close the menu so clickRowAction succeeds
  await page.keyboard.press('Escape')

  // stop it so we can try rebooting a stopped instance
  await clickRowAction(page, 'not-there-yet', 'Stop')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expectInstanceState(page, 'not-there-yet', 'stopping')
  await expectInstanceState(page, 'not-there-yet', 'stopped')
  // reboot is still disabled for a stopped instance
  await clickRowActions(page, 'not-there-yet')
  await expect(page.getByRole('menuitem', { name: 'Reboot' })).toBeDisabled()
})

test('cannot resize a running or starting instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')

  await expectInstanceState(page, 'db1', 'running')
  await clickRowActions(page, 'db1')
  await expect(page.getByRole('menuitem', { name: 'Resize' })).toBeDisabled()

  await page.keyboard.press('Escape') // get out of the menu

  await expectInstanceState(page, 'not-there-yet', 'starting')
  await clickRowActions(page, 'not-there-yet')
  await expect(page.getByRole('menuitem', { name: 'Resize' })).toBeDisabled()
})

test('can resize a failed or stopped instance', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')
  const table = page.getByRole('table')

  // resize 'you-fail', currently in a failed state
  await expectRowVisible(table, {
    name: 'you-fail',
    CPU: '4 vCPUs',
    Memory: '6 GiB',
    state: expect.stringMatching(/^failed\d+s$/),
  })
  await clickRowAction(page, 'you-fail', 'Resize')
  const resizeModal = page.getByRole('dialog', { name: 'Resize instance' })
  await expect(resizeModal).toBeVisible()
  await fillNumberInput(resizeModal.getByRole('textbox', { name: 'vCPUs' }), '10')
  await fillNumberInput(resizeModal.getByRole('textbox', { name: 'Memory' }), '20')
  await resizeModal.getByRole('button', { name: 'Resize' }).click()
  await expectRowVisible(table, {
    name: 'you-fail',
    CPU: '10 vCPUs',
    Memory: '20 GiB',
    state: expect.stringMatching(/^failed\d+s$/),
  })

  // resize 'db1', which needs to be stopped first
  await expectRowVisible(table, {
    name: 'db1',
    CPU: '2 vCPUs',
    Memory: '4 GiB',
    state: expect.stringMatching(/^running\d+s$/),
  })

  await clickRowAction(page, 'db1', 'Stop')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expectInstanceState(page, 'db1', 'stopping')
  await expectInstanceState(page, 'db1', 'stopped')

  await clickRowAction(page, 'db1', 'Resize')
  await expect(resizeModal).toBeVisible()
  await expect(resizeModal.getByText('Current (db1): 2 vCPUs / 4 GiB')).toBeVisible()

  await fillNumberInput(resizeModal.getByRole('textbox', { name: 'vCPUs' }), '8')
  await fillNumberInput(resizeModal.getByRole('textbox', { name: 'Memory' }), '16')
  await resizeModal.getByRole('button', { name: 'Resize' }).click()
  await expectRowVisible(table, {
    name: 'db1',
    CPU: '8 vCPUs',
    Memory: '16 GiB',
    state: expect.stringMatching(/^stopped\d+s$/),
  })
})

test('resize modal stays open on server error', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')

  // 'instance-update-error' is a failed instance whose mock handler rejects updates
  await clickRowAction(page, 'instance-update-error', 'Resize')
  const resizeModal = page.getByRole('dialog', { name: 'Resize instance' })
  await expect(resizeModal).toBeVisible()

  await fillNumberInput(resizeModal.getByRole('textbox', { name: 'vCPUs' }), '10')
  await fillNumberInput(resizeModal.getByRole('textbox', { name: 'Memory' }), '20')
  await resizeModal.getByRole('button', { name: 'Resize' }).click()

  // Error renders inline inside the modal; modal stays open so the user can
  // see the error and adjust values.
  await expect(resizeModal).toContainText('Cannot update instance')
  await expect(resizeModal).toBeVisible()
})

// https://github.com/oxidecomputer/console/issues/3481
test('resize keeps changes made outside the console', async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db-stopped')
  // wait until the mock API is intercepting requests and the instance is cached
  await expect(page.getByRole('heading', { name: 'db-stopped' })).toBeVisible()

  // Simulate an update from outside the console (e.g., the CLI) with a request
  // from the API client the app puts on window. It has to be done this way
  // because the server lives inside the page. We don't poll stopped instances,
  // so the copy in the query cache remains out of date.
  await page.evaluate(async () => {
    const selector = {
      path: { instance: 'db-stopped' },
      query: { project: 'mock-project' },
    }
    const view = await window.oxide.instanceView(selector)
    if (view.type !== 'success') throw new Error('instance fetch failed')
    const instance = view.data
    const update = await window.oxide.instanceUpdate({
      ...selector,
      body: {
        ncpus: instance.ncpus,
        memory: instance.memory,
        bootDisk: instance.bootDiskId ?? null,
        enableJumboFrames: instance.enableJumboFrames,
        stopTimeoutSeconds: instance.stopTimeoutSeconds,
        virtualPlatform: instance.virtualPlatform,
        cpuPlatform: 'amd_turin',
        autoRestartPolicy: 'never',
      },
    })
    if (update.type !== 'success') throw new Error('instance update failed')
  })

  await page.getByRole('button', { name: 'Instance actions' }).click()
  await page.getByRole('menuitem', { name: 'Resize' }).click()
  const resizeModal = page.getByRole('dialog', { name: 'Resize instance' })
  await fillNumberInput(resizeModal.getByRole('textbox', { name: 'vCPUs' }), '8')
  await resizeModal.getByRole('button', { name: 'Resize' }).click()
  await expect(resizeModal).toBeHidden()
  await expect(page.getByText('8 vCPUs')).toBeVisible()

  // CPU platform isn't shown anywhere in the UI
  const cpuPlatform = await page.evaluate(async () => {
    const result = await window.oxide.instanceView({
      path: { instance: 'db-stopped' },
      query: { project: 'mock-project' },
    })
    return result.type === 'success' ? result.data.cpuPlatform : undefined
  })
  expect(cpuPlatform).toEqual('amd_turin')

  await page.getByRole('tab', { name: 'Settings' }).click()
  await expect(page.getByRole('button', { name: 'Policy' })).toContainText('Never')
})

test('resize vCPU limits follow the virtual platform', async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db-stopped')
  await expect(page.getByRole('heading', { name: 'db-stopped' })).toBeVisible()

  const resizeModal = page.getByRole('dialog', { name: 'Resize instance' })
  const vcpus = resizeModal.getByRole('textbox', { name: 'vCPUs' })
  const resizeButton = resizeModal.getByRole('button', { name: 'Resize' })

  // default virtual platform: odd counts allowed, max 254
  await page.getByRole('button', { name: 'Instance actions' }).click()
  await page.getByRole('menuitem', { name: 'Resize' }).click()
  await fillNumberInput(vcpus, '7')
  await expect(resizeButton).toBeEnabled()
  await fillNumberInput(vcpus, '255')
  await expect(resizeModal.getByText('Can be at most 254')).toBeVisible()
  await expect(resizeButton).toBeDisabled()
  await resizeModal.getByRole('button', { name: 'Cancel' }).click()
  await expect(resizeModal).toBeHidden()

  // The console cannot set the platforms, so set them the way the CLI would
  await page.evaluate(async () => {
    const selector = {
      path: { instance: 'db-stopped' },
      query: { project: 'mock-project' },
    }
    const view = await window.oxide.instanceView(selector)
    if (view.type !== 'success') throw new Error('instance fetch failed')
    const instance = view.data
    const update = await window.oxide.instanceUpdate({
      ...selector,
      body: {
        ncpus: 4,
        memory: instance.memory,
        bootDisk: instance.bootDiskId ?? null,
        enableJumboFrames: instance.enableJumboFrames,
        stopTimeoutSeconds: instance.stopTimeoutSeconds,
        virtualPlatform: 'generic_v1_latest',
        cpuPlatform: 'amd_turin_v3',
        autoRestartPolicy: instance.autoRestartPolicy ?? null,
      },
    })
    if (update.type !== 'success') throw new Error('instance update failed')
  })
  // Stopped instances are not polled. The vCPU count shows when the page has
  // the updated instance.
  await page.getByRole('button', { name: 'Refresh data' }).click()
  await expect(page.getByText('4 vCPUs')).toBeVisible()

  await page.getByRole('button', { name: 'Instance actions' }).click()
  await page.getByRole('menuitem', { name: 'Resize' }).click()
  await fillNumberInput(vcpus, '7')
  await expect(resizeModal.getByText('Must be an even number')).toBeVisible()
  await expect(resizeButton).toBeDisabled()
  await fillNumberInput(vcpus, '386')
  await expect(resizeModal.getByText('Can be at most 384')).toBeVisible()
  await fillNumberInput(vcpus, '384')
  await resizeButton.click()
  await expect(resizeModal).toBeHidden()
  await expect(page.getByText('384 vCPUs')).toBeVisible()
})

test('delete from instance detail', async ({ page }) => {
  await page.goto('/projects/mock-project/instances/you-fail')

  await page.getByRole('button', { name: 'Instance actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()

  await expect(page).toHaveURL('/projects/mock-project/instances')
  await expect(page.getByRole('cell', { name: 'db1' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'you-fail' })).toBeHidden()
})

test('instance table', async ({ page }) => {
  await page.goto('/projects/mock-project/instances')

  const table = page.getByRole('table')
  await expectRowVisible(table, {
    name: 'db1',
    CPU: '2 vCPUs',
    Memory: '4 GiB',
    state: expect.stringMatching(/^running\d+s$/),
  })
  await expectRowVisible(table, {
    name: 'you-fail',
    CPU: '4 vCPUs',
    Memory: '6 GiB',
    state: expect.stringMatching(/^failed\d+s$/),
  })
  await expectRowVisible(table, {
    name: 'not-there-yet',
    CPU: '2 vCPUs',
    Memory: '8 GiB',
    state: expect.stringMatching(/^starting\d+s$/),
  })
})

async function expectRowMenuStaysOpen(page: Page, rowSelector: string) {
  // stop, but don't wait until the state has changed
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await closeToast(page)

  const menu = page.getByRole('menu')
  const stopped = page.getByText('statestopped')

  await expect(menu).toBeHidden()
  await expect(stopped).toBeHidden()

  await clickRowActions(page, rowSelector)
  await expect(stopped).toBeHidden() // still not stopped yet
  await expect(menu).toBeVisible()

  // now we're stopped, which means polling has happened, but the
  // menu remains visible
  await expect(stopped).toBeVisible()
  await expect(menu).toBeVisible()
}

// silly tests, but we've reintroduced this bug like 3 times

test("polling doesn't close row actions: IPs table", async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db1/networking')
  await expectRowMenuStaysOpen(page, '123.4.56.0')
})

test("polling doesn't close row actions: NICs table", async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db1/networking')
  await expectRowMenuStaysOpen(page, 'my-nic')
})

test("polling doesn't close row actions: boot disk", async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db1')
  await expectRowMenuStaysOpen(page, 'disk-1')
})

test("polling doesn't close row actions: other disk", async ({ page }) => {
  await page.goto('/projects/mock-project/instances/db1')
  await expectRowMenuStaysOpen(page, 'disk-2')
})

test("polling doesn't close row actions: instances", async ({ page }) => {
  await page.goto('/projects/mock-project/instances')

  // can't use the cool function because it's *slightly* different
  await clickRowAction(page, 'db1', 'Stop')
  await page.getByRole('button', { name: 'Confirm' }).click()
  await closeToast(page)

  const menu = page.getByRole('menu')
  // scope to db1's row — db-stopped is also in the table with state 'stopped'
  const db1Row = page.getByRole('row', { name: 'db1', exact: false })
  const stopped = db1Row.getByText('stopped')

  await expect(menu).toBeHidden()
  await expect(stopped).toBeHidden()

  await clickRowActions(page, 'db1')
  await expect(stopped).toBeHidden() // still not stopped yet
  await expect(menu).toBeVisible()

  // now we're stopped, which means polling has happened, but the
  // menu remains visible
  await expect(stopped).toBeVisible()
  await expect(menu).toBeVisible()
})
