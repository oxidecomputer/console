/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */

import { expect, test, type Page } from '@playwright/test'

async function getCrumbs(page: Page) {
  // CSS locator instead of getByRole so we can still read breadcrumbs while a
  // dialog is open — base-ui sets aria-hidden on outside content, which hides
  // the nav from the accessibility tree.
  const links = await page.locator('nav[aria-label="Breadcrumbs"] a').all()
  return Promise.all(
    links.map(async (link) => [await link.textContent(), await link.getAttribute('href')])
  )
}

type Pair = [string, string]

async function expectCrumbs(page: Page, crumbs: Pair[]) {
  await expect.poll(() => getCrumbs(page)).toEqual(crumbs)
}

const projectCrumbs: Pair[] = [
  ['Projects', '/projects'],
  ['mock-project', '/projects/mock-project/instances'],
]

// Not trying to get too comprehensive about testing the crumbs, that's what the
// big snapshot unit test is for. Just testing a couple of cases here to make
// sure the functions tested by the unit test are hooked up right in the UI.
test('breadcrumbs', async ({ page }) => {
  await page.goto('/projects/mock-project/vpcs')
  const vpcsCrumbs: Pair[] = [...projectCrumbs, ['VPCs', '/projects/mock-project/vpcs']]
  await expectCrumbs(page, vpcsCrumbs)

  // the breadcrumbs should be the same with the form open because
  // the form route doesn't have its own crumb
  await page.getByRole('link', { name: 'New VPC' }).click()
  await expect(page).toHaveURL('/projects/mock-project/vpcs-new')
  await expect(page.getByRole('dialog', { name: 'Create VPC' })).toBeVisible()
  await expectCrumbs(page, vpcsCrumbs)

  // try a nested one with a tab
  await page.goto('/projects/mock-project/instances/db1/networking')
  await expect(page.getByRole('tab', { name: 'Networking' })).toBeVisible()
  await expectCrumbs(page, [
    ...projectCrumbs,
    ['Instances', '/projects/mock-project/instances'],
    ['db1', '/projects/mock-project/instances/db1/storage'],
    ['Networking', '/projects/mock-project/instances/db1/networking'],
  ])

  // test a settings page
  await page.goto('/settings/ssh-keys')
  await expectCrumbs(page, [
    ['Settings', '/settings/profile'],
    ['SSH Keys', '/settings/ssh-keys'],
  ])

  // test a couple of system pages
  await page.goto('/system/silos/maze-war')
  const siloCrumbs: Pair[] = [
    ['Silos', '/system/silos'],
    ['maze-war', '/system/silos/maze-war/idps'],
    ['Identity Providers', '/system/silos/maze-war/idps'],
  ]
  await expectCrumbs(page, siloCrumbs)
  // same crumbs on IdP detail side modal
  await page.getByRole('link', { name: 'mock-idp' }).click()
  await expect(page).toHaveURL('/system/silos/maze-war/idps/saml/mock-idp')
  await expectCrumbs(page, siloCrumbs)

  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Fleet Roles' }).click()
  await expect(page).toHaveURL('/system/silos/maze-war/fleet-roles')
  await expectCrumbs(page, [
    ['Silos', '/system/silos'],
    ['maze-war', '/system/silos/maze-war/idps'],
    ['Fleet Roles', '/system/silos/maze-war/fleet-roles'],
  ])

  await page.goto('/system/networking/ip-pools/ip-pool-1')
  const poolCrumbs: Pair[] = [
    ['IP Pools', '/system/networking/ip-pools'],
    ['ip-pool-1', '/system/networking/ip-pools/ip-pool-1'],
  ]
  await expectCrumbs(page, poolCrumbs)
  await page.getByRole('link', { name: 'Add range' }).click()
  await expect(page).toHaveURL('/system/networking/ip-pools/ip-pool-1/ranges-add')
  await expect(page.getByRole('dialog', { name: 'Add IP range' })).toBeVisible()
  await expectCrumbs(page, poolCrumbs)
})

test('mobile breadcrumbs keep top-bar actions visible and expose the full path', async ({
  page,
}) => {
  await page.setViewportSize({ width: 404, height: 800 })
  await page.goto('/projects/mock-project/instances/db1/networking')

  const breadcrumbs = page.getByRole('navigation', { name: 'Breadcrumbs' })
  await expect(breadcrumbs.getByRole('link', { name: 'Networking' })).toBeVisible()

  // A long path must leave the persistent actions usable at narrow widths.
  await expect(
    page.getByRole('button', { name: 'Switch between system and silo' })
  ).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'User menu' })).toBeInViewport({ ratio: 1 })

  await page.setViewportSize({ width: 650, height: 800 })
  await expect
    .poll(() => breadcrumbs.getByRole('link').allTextContents())
    .toEqual(expect.arrayContaining(['db1', 'Networking']))

  await page.setViewportSize({ width: 750, height: 800 })
  await expect
    .poll(() => breadcrumbs.getByRole('link').allTextContents())
    .toEqual(expect.arrayContaining(['Instances', 'db1', 'Networking']))

  await page.setViewportSize({ width: 404, height: 800 })

  await breadcrumbs.getByRole('button', { name: 'Show full breadcrumb path' }).click()
  const menuItems = page.getByRole('menuitem')
  await expect(menuItems).toHaveText([
    'Projects',
    'mock-project',
    'Instances',
    'db1',
    'Networking',
  ])

  await page.getByRole('menuitem', { name: 'Instances' }).click()
  await expect(page).toHaveURL('/projects/mock-project/instances')
})

// Compare the text's rendered width to the link's box rather than scrollWidth to
// clientWidth: the link's target-* hit area is an abspos ::after that overflows
// the box and inflates scrollWidth even when nothing is truncated
const isTextUntruncated = (element: Element) => {
  const range = document.createRange()
  range.selectNodeContents(element)
  return range.getBoundingClientRect().width <= element.getBoundingClientRect().width + 0.5
}

test('long breadcrumbs collapse without displacing top-bar actions', async ({ page }) => {
  await page.setViewportSize({ width: 650, height: 800 })
  await page.goto('/projects/other-project/instances/failed-cooled-restart-never/settings')

  const breadcrumbs = page.getByRole('navigation', { name: 'Breadcrumbs' })
  const visibleCrumbs = breadcrumbs.getByRole('link')
  await expect(visibleCrumbs.last()).toHaveText('Settings')
  for (const crumb of await visibleCrumbs.all()) {
    if (await crumb.getAttribute('aria-current')) continue
    await expect.poll(() => crumb.evaluate(isTextUntruncated)).toBe(true)
  }
  await expect(
    page.getByRole('button', { name: 'Switch between system and silo' })
  ).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'User menu' })).toBeInViewport({ ratio: 1 })

  await breadcrumbs.getByRole('button', { name: 'Show full breadcrumb path' }).click()
  const longMenuItem = page.getByRole('menuitem', {
    name: 'failed-cooled-restart-never',
  })
  await expect(longMenuItem).toBeVisible()
  await expect
    .poll(() =>
      longMenuItem.evaluate((element) => {
        const { left, right } = element.getBoundingClientRect()
        return left >= 0 && right <= window.innerWidth
      })
    )
    .toBe(true)
})

test('desktop breadcrumbs collapse whole leading crumbs instead of shrinking each one', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 800 })
  await page.goto('/projects/mock-project/vpcs/default/routers/mock-system-router')

  const breadcrumbs = page.getByRole('navigation', { name: 'Breadcrumbs' })
  await expect(
    breadcrumbs.getByRole('button', { name: 'Show full breadcrumb path' })
  ).toBeVisible()

  const visibleCrumbs = breadcrumbs.getByRole('link')
  await expect(visibleCrumbs.last()).toHaveText('Routes')
  for (const crumb of await visibleCrumbs.all()) {
    if (await crumb.getAttribute('aria-current')) continue
    await expect.poll(() => crumb.evaluate(isTextUntruncated)).toBe(true)
  }
})
