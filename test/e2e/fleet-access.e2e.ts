/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import {
  crossSiloGroupId,
  crossSiloUserId,
  user2,
  user3,
  user4,
  user6,
} from '@oxide/api-mocks'

import { expect, expectRowVisible, expectToast, getPageAsUser, test } from './utils'

test('Click through fleet access page', async ({ page }) => {
  await page.goto('/system/access')

  const table = page.getByRole('table')

  // initial fleet role assignments: Hannah Arendt (admin), Jane Austen (viewer)
  await expect(page.getByRole('heading', { name: /Fleet Access/ })).toBeVisible()
  await expectRowVisible(table, {
    Name: 'Hannah Arendt',
    Type: 'User',
    'Fleet role': 'fleet.admin',
  })
  await expectRowVisible(table, {
    Name: 'Jane Austen',
    Type: 'User',
    'Fleet role': 'fleet.viewer',
  })
  await expect(page.getByRole('cell', { name: user3.display_name })).toBeHidden()

  // cross-silo user and group show UUID fallback since names can't be resolved
  await expectRowVisible(table, {
    Name: crossSiloUserId,
    Type: 'User',
    'Fleet role': 'fleet.collaborator',
  })
  await expectRowVisible(table, {
    Name: crossSiloGroupId,
    Type: 'Group',
    'Fleet role': 'fleet.viewer',
  })

  // role mapping rows from silos with mapped_fleet_roles
  await expectRowVisible(table, {
    Name: 'Any silo.collaborator in maze-war',
    Type: 'Role mapping',
    'Fleet role': 'fleet.admin',
  })
  await expectRowVisible(table, {
    Name: 'Any silo.viewer in myriad',
    Type: 'Role mapping',
    'Fleet role': 'fleet.viewer',
  })

  // Add user 3 as collaborator
  await page.getByRole('button', { name: 'Add user or group' }).click()
  await expect(page.getByRole('heading', { name: /Add user or group/ })).toBeVisible()

  await page.getByRole('combobox', { name: 'User or group' }).click()
  // users already assigned should not be in the list
  await expect(page.getByRole('option', { name: 'Hannah Arendt' })).toBeHidden()
  await expect(page.getByRole('option', { name: 'Jacob Klein' })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Hans Jonas' })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Simone de Beauvoir' })).toBeVisible()

  await page.getByRole('combobox', { name: 'User or group' }).fill('Jacob Klein')
  await page.getByRole('option', { name: 'Jacob Klein' }).click()
  await page.getByRole('radio', { name: /^Collaborator / }).click()
  await page.getByRole('button', { name: 'Assign role' }).click()
  await expectToast(page, 'Role assigned')

  // user 3 shows up in the table
  await expectRowVisible(table, {
    Name: 'Jacob Klein',
    Type: 'User',
    'Fleet role': 'fleet.collaborator',
  })

  // change user 3's role from collaborator to viewer
  await page
    .getByRole('row', { name: user3.display_name, exact: false })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await page.getByRole('menuitem', { name: 'Change fleet role' }).click()

  await expect(page.getByRole('heading', { name: /Edit fleet role/ })).toBeVisible()
  await expect(page.getByRole('radio', { name: /^Collaborator / })).toBeChecked()

  await page.getByRole('radio', { name: /^Viewer / }).click()
  await page.getByRole('button', { name: 'Update role' }).click()
  await expectToast(page, 'Role updated')

  await expectRowVisible(table, { Name: user3.display_name, 'Fleet role': 'fleet.viewer' })

  // remove user 3
  const user3Row = page.getByRole('row', { name: user3.display_name, exact: false })
  await expect(user3Row).toBeVisible()
  await user3Row.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove fleet role' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expectToast(page, 'Role removed')
  await expect(user3Row).toBeHidden()
})

// https://github.com/oxidecomputer/console/issues/3481
test('Role changes keep roles assigned outside the console', async ({ page }) => {
  await page.goto('/system/access')
  const table = page.getByRole('table')
  const jacobRow = page.getByRole('row', { name: 'Jacob Klein', exact: false })
  // Simulate a role assignment from outside the console (e.g., the CLI) with a
  // request from the API client the app puts on window. It has to be done this
  // way because the server lives inside the page. The policy in the query cache
  // remains out of date.
  const assignOutside = (identityId: string) =>
    page.evaluate(async (identityId) => {
      const view = await window.oxide.systemPolicyView({})
      if (view.type !== 'success') throw new Error('policy fetch failed')
      const assignment = {
        identityId,
        identityType: 'silo_user',
        roleName: 'viewer',
      } as const
      const body = { roleAssignments: [...view.data.roleAssignments, assignment] }
      const update = await window.oxide.systemPolicyUpdate({ body })
      if (update.type !== 'success') throw new Error('policy update failed')
    }, identityId)

  // add
  await page.getByRole('button', { name: 'Add user or group' }).click()
  await page.getByRole('combobox', { name: 'User or group' }).fill('Jacob Klein')
  await page.getByRole('option', { name: 'Jacob Klein' }).click()
  await page.getByRole('radio', { name: /^Collaborator / }).click()
  await assignOutside(user2.id)
  await page.getByRole('button', { name: 'Assign role' }).click()
  await expectToast(page, 'Role assigned')

  // change
  await jacobRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change fleet role' }).click()
  await page.getByRole('radio', { name: /^Viewer / }).click()
  await assignOutside(user4.id)
  await page.getByRole('button', { name: 'Update role' }).click()
  await expectToast(page, 'Role updated')

  // remove
  await jacobRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove fleet role' }).click()
  await assignOutside(user6.id)
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expectToast(page, 'Role removed')
  await expect(jacobRow).toBeHidden()

  for (const Name of ['Hans Jonas', 'Simone de Beauvoir', 'Herbert Marcuse']) {
    await expectRowVisible(table, { Name, 'Fleet role': 'fleet.viewer' })
  }
})

test('Add a group to fleet access', async ({ page }) => {
  await page.goto('/system/access')

  const table = page.getByRole('table')

  // groups should not already be in the table
  await expect(page.getByRole('cell', { name: 'web-devs' })).toBeHidden()

  await page.getByRole('button', { name: 'Add user or group' }).click()
  await page.getByRole('combobox', { name: 'User or group' }).click()

  // groups appear before users in the picker, with a "Group" badge
  await expect(page.getByRole('option', { name: /web-devs/ })).toBeVisible()
  await expect(page.getByRole('option', { name: /kernel-devs/ })).toBeVisible()

  await page.getByRole('option', { name: /web-devs/ }).click()
  await page.getByRole('radio', { name: /^Viewer / }).click()
  await page.getByRole('button', { name: 'Assign role' }).click()
  await expectToast(page, 'Role assigned')

  await expectRowVisible(table, {
    Name: 'web-devs',
    Type: 'Group',
    'Fleet role': 'fleet.viewer',
  })
})

test('Self-removal warning on delete', async ({ page }) => {
  await page.goto('/system/access')

  // Hannah Arendt is the logged-in user with fleet admin
  const hannahRow = page.getByRole('row', { name: 'Hannah Arendt', exact: false })
  await hannahRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove fleet role' }).click()

  // confirm dialog should show the self-removal warning
  await expect(page.getByText('This could remove your own fleet access.')).toBeVisible()

  // confirming requires typing your own name
  const dialog = page.getByRole('dialog', { name: 'Remove role assignment' })
  const confirm = dialog.getByRole('button', { name: 'Confirm' })
  await expect(confirm).toBeDisabled()
  await dialog.getByRole('textbox').fill('Hannah')
  await expect(confirm).toBeDisabled()
  await dialog.getByRole('textbox').fill('Hannah Arendt')
  await expect(confirm).toBeEnabled()

  // cancel instead of confirming
  await page.getByRole('button', { name: 'Cancel' }).click()
})

test('Fleet viewer sees an error when changing fleet roles', async ({ browser }) => {
  // Jane Austen is only a fleet viewer, so she lacks `modify` on the fleet
  // policy. The actions stay enabled because fleet admin can also come from a
  // silo's mapped_fleet_roles, which the client can't see, so the API rejects
  // the change and the form shows the error.
  const page = await getPageAsUser(browser, 'Jane Austen')
  await page.goto('/system/access')

  await expect(page.getByRole('heading', { name: /Fleet Access/ })).toBeVisible()

  await page
    .getByRole('row', { name: 'Hannah Arendt', exact: false })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await page.getByRole('menuitem', { name: 'Change fleet role' }).click()

  const dialog = page.getByRole('dialog', { name: 'Edit fleet role' })
  await dialog.getByRole('radio', { name: /^Viewer / }).click()
  await dialog.getByRole('button', { name: 'Update role' }).click()
  await expect(dialog.getByText('Action not authorized')).toBeVisible()
})

test('Cross-silo user shows UUID with tooltip', async ({ page }) => {
  await page.goto('/system/access')

  // cross-silo user's name can't be resolved, so UUID is shown
  const userCell = page.getByRole('cell', { name: crossSiloUserId })
  await expect(userCell).toBeVisible()
  await userCell.getByRole('button', { name: 'Tip' }).hover()
  await expect(
    page
      .getByRole('tooltip')
      .getByText("Can't resolve name because user is not in your silo")
  ).toBeVisible()

  // dismiss the first tooltip before checking the group's
  await page.getByRole('heading', { name: /Fleet Access/ }).click()

  // same for a cross-silo group
  const groupCell = page.getByRole('cell', { name: crossSiloGroupId })
  await expect(groupCell).toBeVisible()
  await groupCell.getByRole('button', { name: 'Tip' }).hover()
  await expect(
    page
      .getByRole('tooltip')
      .getByText("Can't resolve name because group is not in your silo")
  ).toBeVisible()
})

test('Role mapping row links to silo fleet roles', async ({ page }) => {
  await page.goto('/system/access')

  // click the silo name link in a mapping row
  await page.getByRole('link', { name: 'maze-war' }).click()
  await expect(page).toHaveURL(/\/system\/silos\/maze-war\/fleet-roles/)
  await expect(page.getByText('Silo collaboratorFleet admin')).toBeVisible()
  await expect(page.getByText('Silo adminFleet collaborator')).toBeHidden()
})

test('Removing or lowering a group role you hold through membership warns when it is your last admin role', async ({
  page,
}) => {
  await page.goto('/system/access')
  const table = page.getByRole('table')

  // Hannah, the mock session user, is a member of web-devs
  await page.getByRole('button', { name: 'Add user or group' }).click()
  await page.getByRole('combobox', { name: 'User or group' }).click()
  await page.getByRole('option', { name: /web-devs/ }).click()
  await page.getByRole('radio', { name: /^Admin / }).click()
  await page.getByRole('button', { name: 'Assign role' }).click()
  await expectToast(page, 'Role assigned')
  await expectRowVisible(table, { Name: 'web-devs', 'Fleet role': 'fleet.admin' })

  const groupRow = page.getByRole('row', { name: 'web-devs', exact: false })
  const confirmDialog = page.getByRole('dialog', { name: 'Remove role assignment' })
  const editForm = page.getByRole('dialog', { name: 'Edit fleet role' })
  const demotionWarning = editForm.getByText(
    'This could remove your ability to manage fleet roles.'
  )

  // her direct fleet admin role still grants access, so no warning
  await groupRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove fleet role' }).click()
  await expect(confirmDialog).toBeVisible()
  await expect(confirmDialog).not.toContainText('remove your own')
  await expect(confirmDialog.getByRole('textbox')).toBeHidden()
  await confirmDialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirmDialog).toBeHidden()

  // lowering the group role needs no warning for the same reason
  await groupRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change fleet role' }).click()
  await editForm.getByRole('radio', { name: /^Viewer / }).click()
  await expect(demotionWarning).toBeHidden()
  await editForm.getByRole('button', { name: 'Cancel' }).click()
  await expect(editForm).toBeHidden()

  // remove her direct role, leaving web-devs as her only source of fleet admin.
  // web-devs keeps her access, so this one needs no warning either
  const hannahRow = page.getByRole('row', { name: 'Hannah Arendt', exact: false })
  await hannahRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove fleet role' }).click()
  await expect(confirmDialog).not.toContainText('remove your own')
  await confirmDialog.getByRole('button', { name: 'Confirm' }).click()
  await expectToast(page, 'Role removed')
  await expect(hannahRow).toBeHidden()

  // now removing the group role warns and requires typing the group name
  await groupRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove fleet role' }).click()
  await expect(confirmDialog).toContainText('This could remove your own fleet access.')
  const confirm = confirmDialog.getByRole('button', { name: 'Confirm' })
  await expect(confirm).toBeDisabled()
  await confirmDialog.getByRole('textbox').fill('web-devs')
  await expect(confirm).toBeEnabled()
  await confirmDialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirmDialog).toBeHidden()

  // and so does lowering it
  await groupRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change fleet role' }).click()
  await editForm.getByRole('radio', { name: /^Viewer / }).click()
  await expect(demotionWarning).toBeVisible()
  const update = editForm.getByRole('button', { name: 'Update role' })
  await expect(update).toBeDisabled()
  await editForm.getByRole('textbox').fill('web-devs')
  await expect(update).toBeEnabled()
})
