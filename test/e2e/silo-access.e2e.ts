/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { deletedSiloUserId, user2, user4, user6 } from '@oxide/api-mocks'

import { expect, expectRowVisible, getPageAsUser, test } from './utils'

test('Non-admin cannot change or remove silo roles', async ({ browser }) => {
  // Hans Jonas is only a silo collaborator (via the real-estate-devs group), so
  // he lacks `modify` on the silo and can't edit role assignments. Both side
  // modal actions should be disabled with an explanation.
  const page = await getPageAsUser(browser, 'Hans Jonas')
  await page.goto('/access/users')

  await expect(page.getByRole('heading', { name: 'Silo Access' })).toBeVisible()

  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  await page
    .getByRole('dialog', { name: 'User' })
    .getByRole('row')
    .filter({ hasText: 'Direct' })
    .getByRole('button', { name: 'Row actions' })
    .click()

  const changeRole = page.getByRole('menuitem', { name: 'Change silo role' })
  await expect(changeRole).toBeDisabled()
  await changeRole.hover()
  await expect(page.getByRole('tooltip')).toHaveText(
    "You don't have permission to change silo roles"
  )

  const removeRole = page.getByRole('menuitem', { name: 'Remove silo role' })
  await expect(removeRole).toBeDisabled()
  await removeRole.hover()
  await expect(page.getByRole('tooltip')).toHaveText(
    "You don't have permission to remove silo roles"
  )
})

test('Silo Access page lands on Groups tab; Users tab shows direct + via-group silo roles', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Silo Access' }).click()
  await expect(page).toHaveURL(/\/access\/groups$/)
  await expect(page.getByRole('heading', { name: 'Silo Access' })).toBeVisible()

  // Users tab comes second
  await page.getByRole('tab', { name: 'Users' }).click()
  await expect(page).toHaveURL(/\/access\/users$/)

  const table = page.getByRole('table')

  // Hannah has a direct silo.admin assignment; Groups column shows the first
  // group (kernel-devs) and "+1" for web-devs
  await expectRowVisible(table, {
    Name: 'Hannah Arendt',
    Role: 'silo.admin',
    Groups: 'kernel-devs+1',
  })

  // Hans Jonas has no direct role but inherits silo.collaborator from real-estate-devs
  await expectRowVisible(table, {
    Name: 'Hans Jonas',
    Role: 'silo.collaborator',
    Groups: 'real-estate-devs',
  })

  // Jacob Klein has no silo role and no groups
  await expectRowVisible(table, { Name: 'Jacob Klein', Role: '—', Groups: '—' })

  // Jane Austen has a direct silo.viewer role but inherits the stronger
  // silo.collaborator via real-estate-devs, so her effective role is
  // collaborator; the other role is only shown in the detail side modal
  await expectRowVisible(table, {
    Name: 'Jane Austen',
    Role: 'silo.collaborator',
    Groups: 'real-estate-devs',
  })

  // the effective role is inherited, so an info icon names the source group
  const janeRow = table.getByRole('row', { name: 'Jane Austen', exact: false })
  await janeRow.getByRole('button', { name: 'Tip' }).hover()
  await expect(page.getByRole('tooltip')).toContainText('via real-estate-devs')
})

test('User details side modal shows assigned + via-group roles and group list', async ({
  page,
}) => {
  await page.goto('/access/users')

  // Open Hannah's details
  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  await expect(page).toHaveURL(/\/access\/users\/[0-9a-f-]+$/)
  const modal = page.getByRole('dialog')
  await expect(modal).toBeVisible()
  await expect(modal.getByText('Hannah Arendt')).toBeVisible()

  await expect(modal.getByLabel('Properties table')).toContainText(
    'Effective rolesilo.admin'
  )
  await expect(modal.getByText('Assignments', { exact: true })).toBeVisible()

  // Direct silo.admin assignment
  const roleRow = modal.getByRole('row').filter({ hasText: 'silo.admin' })
  await expect(roleRow).toBeVisible()
  await expect(roleRow).toContainText('Direct')

  // Group memberships
  await expect(modal.getByRole('cell', { name: 'kernel-devs' })).toBeVisible()
  await expect(modal.getByRole('cell', { name: 'web-devs' })).toBeVisible()

  await expect(modal.getByRole('link', { name: 'Silo Roles' })).toHaveAttribute(
    'href',
    'https://docs.oxide.computer/guides/configuring-access#_silo'
  )
  await expect(modal.getByRole('link', { name: 'Managing Groups' })).toBeHidden()

  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await expect(modal).toBeHidden()
  await expect(page).toHaveURL(/\/access\/users$/)

  // Hans Jonas inherits silo.collaborator via real-estate-devs
  await page.getByRole('link', { name: 'Hans Jonas' }).click()
  await expect(modal).toBeVisible()
  const viaRow = modal.getByRole('row').filter({ hasText: 'silo.collaborator' })
  await expect(viaRow).toContainText('via real-estate-devs')
})

test('Change and remove a role from the user details side modal', async ({ page }) => {
  await page.goto('/access/users')
  await page.getByRole('link', { name: 'Jane Austen' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })
  await expect(sideModal).toBeVisible()

  // Jane has a direct silo.viewer role and silo.collaborator via real-estate-devs.
  // The stronger one is her effective role.
  await expect(sideModal.getByLabel('Properties table')).toContainText(
    'Effective rolesilo.collaborator'
  )
  const directRow = sideModal.getByRole('row').filter({ hasText: 'Direct' })
  await expect(directRow).toContainText('silo.viewer')

  // the edit modal opens over the side modal, and the side modal stays open after
  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change silo role' }).click()
  const editModal = page.getByRole('dialog', { name: 'Edit silo role' })
  await expect(editModal).toBeVisible()
  await expect(editModal.getByRole('radio', { name: /^Viewer / })).toBeChecked()
  await editModal.getByRole('radio', { name: /^Admin / }).click()
  await editModal.getByRole('button', { name: 'Update role' }).click()
  await expect(editModal).toBeHidden()
  await expect(sideModal).toBeVisible()
  await expect(directRow).toContainText('silo.admin')

  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove silo role' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(directRow).toBeHidden()
  await expect(sideModal).toBeVisible()

  // an inherited role links to its source group
  const viaRow = sideModal.getByRole('row').filter({ hasText: 'via real-estate-devs' })
  await viaRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'View group' }).click()
  await expect(page).toHaveURL(/\/access\/groups\/[0-9a-f-]+$/)
  await expect(page.getByRole('dialog', { name: 'Group' })).toContainText(
    'real-estate-devs'
  )
})

test('Change a role and view members from the group details side modal', async ({
  page,
}) => {
  await page.goto('/access/groups')
  await page.getByRole('link', { name: 'real-estate-devs' }).click()
  const sideModal = page.getByRole('dialog', { name: 'Group' })
  await expect(sideModal.getByLabel('Properties table')).toContainText(
    'Effective rolesilo.collaborator'
  )
  const docLinks = sideModal.getByRole('link', { name: /Roles|Managing/ })
  await expect(docLinks).toHaveText(['Silo Roles', 'Managing Groups'])

  const roleRow = sideModal.getByRole('row').filter({ hasText: 'silo.collaborator' })
  await roleRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change silo role' }).click()
  const editModal = page.getByRole('dialog', { name: 'Edit silo role' })
  await expect(editModal).toContainText('real-estate-devs')
  await expect(editModal.getByRole('radio', { name: /^Collaborator / })).toBeChecked()
  await editModal.getByRole('radio', { name: /^Viewer / }).click()
  await editModal.getByRole('button', { name: 'Update role' }).click()
  await expect(editModal).toBeHidden()
  const viewerRow = sideModal.getByRole('row').filter({ hasText: 'silo.viewer' })
  await expect(viewerRow).toBeVisible()

  await viewerRow.getByRole('button', { name: 'Row actions' }).click()
  const removeRole = page.getByRole('menuitem', { name: 'Remove silo role' })
  await expect(removeRole).toHaveClass(/destructive/)
  await removeRole.click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(
    sideModal.getByRole('row').filter({ hasText: 'No roles assigned' })
  ).toBeVisible()

  // the Groups table reflects the change once the side modal closes
  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await expectRowVisible(page.getByRole('table'), { Name: 'real-estate-devs', Role: '—' })
  await page.getByRole('link', { name: 'real-estate-devs' }).click()

  // members link to their user details
  await sideModal
    .getByRole('row', { name: 'Hans Jonas', exact: false })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await expect(page.getByRole('menuitem', { name: 'Copy ID' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'View user' }).click()
  await expect(page).toHaveURL(/\/access\/users\/[0-9a-f-]+$/)
  await expect(page.getByRole('dialog', { name: 'User' })).toContainText('Hans Jonas')
})

test('Add a role from the group details side modal when none is assigned', async ({
  page,
}) => {
  await page.goto('/access/groups')
  await page.getByRole('link', { name: 'kernel-devs' }).click()
  const sideModal = page.getByRole('dialog', { name: 'Group' })

  // kernel-devs has no silo role
  const emptyRow = sideModal.getByRole('row').filter({ hasText: 'No roles assigned' })
  await emptyRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Add silo role' }).click()
  const addModal = page.getByRole('dialog', { name: 'Add silo role' })
  await addModal.getByRole('radio', { name: /^Viewer / }).click()
  await addModal.getByRole('button', { name: 'Add silo role' }).click()
  await expect(addModal).toBeHidden()
  await expect(sideModal.getByRole('row').filter({ hasText: 'silo.viewer' })).toBeVisible()
  await expect(emptyRow).toBeHidden()

  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await expectRowVisible(page.getByRole('table'), {
    Name: 'kernel-devs',
    Role: 'silo.viewer',
  })
})

test('Add, change, and remove a user role from the user details side modal', async ({
  page,
}) => {
  await page.goto('/access/users')
  const table = page.getByRole('table')

  // Act on Jacob rather than the current user (Hannah, silo admin): demoting or
  // removing our own silo role would revoke our permission to keep editing
  await page.getByRole('link', { name: 'Jacob Klein' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })

  await expect(sideModal.getByLabel('Properties table')).toContainText('Effective role—')

  // Jacob has no silo role and no groups, so only Add is offered
  const emptyRow = sideModal.getByRole('row').filter({ hasText: 'No roles assigned' })
  await emptyRow.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Change silo role' })).toBeHidden()
  await expect(page.getByRole('menuitem', { name: 'Remove silo role' })).toBeHidden()
  await page.getByRole('menuitem', { name: 'Add silo role' }).click()

  // the modal targets Jacob, with no identity picker and no role preselected
  const addModal = page.getByRole('dialog', { name: 'Add silo role' })
  await expect(addModal).toContainText('Jacob Klein')
  await expect(addModal.getByRole('combobox')).toBeHidden()
  await expect(addModal.getByRole('radio', { name: /^Collaborator / })).not.toBeChecked()
  await addModal.getByRole('radio', { name: /^Collaborator / }).click()
  await addModal.getByRole('button', { name: 'Add silo role' }).click()
  await expect(addModal).toBeHidden()
  await expect(emptyRow).toBeHidden()
  const directRow = sideModal.getByRole('row').filter({ hasText: 'Direct' })
  await expect(directRow).toContainText('silo.collaborator')

  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change silo role' }).click()
  const editModal = page.getByRole('dialog', { name: 'Edit silo role' })
  await expect(editModal.getByRole('radio', { name: /^Collaborator / })).toBeChecked()
  await editModal.getByRole('radio', { name: /^Viewer / }).click()
  await editModal.getByRole('button', { name: 'Update role' }).click()
  await expect(directRow).toContainText('silo.viewer')

  // the Users table reflects the change once the side modal closes
  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await expectRowVisible(table, { Name: 'Jacob Klein', Role: 'silo.viewer' })

  // remove Jacob's direct role; he has no group-inherited role, so it goes to —
  await page.getByRole('link', { name: 'Jacob Klein' }).click()
  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove silo role' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(emptyRow).toBeVisible()
  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await expectRowVisible(table, { Name: 'Jacob Klein', Role: '—' })
})

// https://github.com/oxidecomputer/console/issues/3481
test('Role changes keep roles assigned outside the console', async ({ page }) => {
  await page.goto('/access/users')
  await page.getByRole('link', { name: 'Jacob Klein' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })
  // Simulate a role assignment from outside the console (e.g., the CLI) with a
  // request from the API client the app puts on window. It has to be done this
  // way because the server lives inside the page. The policy in the query cache
  // remains out of date.
  const assignOutside = (identityId: string) =>
    page.evaluate(async (identityId) => {
      const view = await window.oxide.policyView({})
      if (view.type !== 'success') throw new Error('policy fetch failed')
      const assignment = {
        identityId,
        identityType: 'silo_user',
        roleName: 'viewer',
      } as const
      const body = { roleAssignments: [...view.data.roleAssignments, assignment] }
      const update = await window.oxide.policyUpdate({ body })
      if (update.type !== 'success') throw new Error('policy update failed')
    }, identityId)

  // add
  const emptyRow = sideModal.getByRole('row').filter({ hasText: 'No roles assigned' })
  await emptyRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Add silo role' }).click()
  const addModal = page.getByRole('dialog', { name: 'Add silo role' })
  await addModal.getByRole('radio', { name: /^Collaborator / }).click()
  await assignOutside(user2.id)
  await addModal.getByRole('button', { name: 'Add silo role' }).click()
  const directRow = sideModal.getByRole('row').filter({ hasText: 'Direct' })
  await expect(directRow).toContainText('silo.collaborator')

  // change
  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change silo role' }).click()
  const editModal = page.getByRole('dialog', { name: 'Edit silo role' })
  await editModal.getByRole('radio', { name: /^Viewer / }).click()
  await assignOutside(user4.id)
  await editModal.getByRole('button', { name: 'Update role' }).click()
  await expect(directRow).toContainText('silo.viewer')

  // remove
  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove silo role' }).click()
  await assignOutside(user6.id)
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(emptyRow).toBeVisible()

  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Show policy' }).click()
  const policyTable = page.getByRole('dialog', { name: 'Silo policy' }).getByRole('table')
  for (const name of ['Hans Jonas', 'Simone de Beauvoir', 'Herbert Marcuse']) {
    await expectRowVisible(policyTable, { 'User or group': name, Role: 'silo.viewer' })
  }
})

test('A user with only inherited roles can get a direct role', async ({ page }) => {
  await page.goto('/access/users')
  await page.getByRole('link', { name: 'Hans Jonas' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })

  // Hans has no direct silo role but inherits silo.collaborator via
  // real-estate-devs, which can't be changed or removed from here
  const viaRow = sideModal.getByRole('row').filter({ hasText: 'via real-estate-devs' })
  await viaRow.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'View group' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Change silo role' })).toBeHidden()
  await expect(page.getByRole('menuitem', { name: 'Remove silo role' })).toBeHidden()
  await expect(page.getByRole('menuitem', { name: 'Add silo role' })).toBeHidden()
  await page.keyboard.press('Escape')

  // a row below the inherited roles offers to add a direct one
  const missingRow = sideModal.getByRole('row').filter({ hasText: 'No direct silo role' })
  await expect(sideModal.getByRole('table').first().getByRole('row').last()).toContainText(
    'No direct silo role'
  )
  await missingRow.getByRole('button', { name: 'Row actions' }).click()

  // Add opens with no role preselected, since there's no direct role to change
  await page.getByRole('menuitem', { name: 'Add silo role' }).click()
  const addModal = page.getByRole('dialog', { name: 'Add silo role' })
  await expect(addModal.getByRole('radio', { name: /^Collaborator / })).not.toBeChecked()
  await addModal.getByRole('radio', { name: /^Viewer / }).click()
  await addModal.getByRole('button', { name: 'Add silo role' }).click()
  await expect(addModal).toBeHidden()
  await expect(sideModal.getByRole('row').filter({ hasText: 'Direct' })).toContainText(
    'silo.viewer'
  )

  // with a direct role in place, the row goes away
  await expect(missingRow).toBeHidden()
})

test('User and group detail URLs open the side modal directly', async ({ page }) => {
  await page.goto('/access/users')
  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  await expect(page.getByRole('dialog')).toContainText('Hannah Arendt')

  // a fresh load of the URL lands on the same user's modal over the Users tab
  // (navigate instead of page.reload(), which doesn't work in Firefox)
  await page.goto(page.url())
  await expect(page.getByRole('dialog')).toContainText('Hannah Arendt')
  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await expect(page).toHaveURL(/\/access\/users$/)
  await expect(page.getByRole('tab', { name: 'Users', selected: true })).toBeVisible()

  await page.goto('/access/groups')
  await page.getByRole('link', { name: 'real-estate-devs' }).click()
  await expect(page.getByRole('dialog')).toContainText('real-estate-devs')
  await page.goto(page.url())
  await expect(page.getByRole('dialog')).toContainText('real-estate-devs')
  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await expect(page).toHaveURL(/\/access\/groups$/)
  await expect(page.getByRole('tab', { name: 'Groups', selected: true })).toBeVisible()
})

test('Unknown user or group ID shows Not Found', async ({ page }) => {
  await page.goto('/access/users/7e5a4f1c-2b3d-4e6f-8a9b-0c1d2e3f4a5b')
  await expect(page.getByText('Page not found')).toBeVisible()
  await page.goto('/access/groups/7e5a4f1c-2b3d-4e6f-8a9b-0c1d2e3f4a5b')
  await expect(page.getByText('Page not found')).toBeVisible()
})

test('Groups tab shows roles and member counts; modal lists members', async ({ page }) => {
  await page.goto('/access/users')

  await page.getByRole('tab', { name: 'Groups' }).click()
  await expect(page).toHaveURL(/\/access\/groups$/)

  const table = page.getByRole('table')

  await expectRowVisible(table, {
    Name: 'real-estate-devs',
    Role: 'silo.collaborator',
    Users: '2',
  })
  await expectRowVisible(table, { Name: 'kernel-devs', Role: '—', Users: '1' })
  await expectRowVisible(table, { Name: 'web-devs', Role: '—', Users: '1' })

  // Open the real-estate-devs group modal
  await page.getByRole('link', { name: 'real-estate-devs' }).click()
  await expect(page).toHaveURL(/\/access\/groups\/[0-9a-f-]+$/)
  const modal = page.getByRole('dialog')
  await expect(modal).toBeVisible()
  await expect(
    modal.getByRole('row').filter({ hasText: 'silo.collaborator' })
  ).toBeVisible()
  await expect(modal.getByRole('cell', { name: 'Hans Jonas' })).toBeVisible()
  await expect(modal.getByRole('cell', { name: 'Jane Austen' })).toBeVisible()
})

test('Removing your last admin role requires typing your name', async ({ page }) => {
  await page.goto('/access/users')

  // Hannah is the mock session user, and her direct silo admin role is her only
  // source of silo admin
  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  await page
    .getByRole('dialog', { name: 'User' })
    .getByRole('row')
    .filter({ hasText: 'Direct' })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await page.getByRole('menuitem', { name: 'Remove silo role' }).click()

  const confirmDialog = page.getByRole('dialog', { name: 'Remove role assignment' })
  await expect(confirmDialog).toContainText(
    'Are you sure you want to remove the admin role for Hannah Arendt?'
  )
  await expect(confirmDialog).toContainText('This could remove your own silo access.')
  const confirm = confirmDialog.getByRole('button', { name: 'Confirm' })
  await expect(confirm).toBeDisabled()
  await confirmDialog.getByRole('textbox').fill('Hannah Arendt')
  await expect(confirm).toBeEnabled()
  await confirmDialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirmDialog).toBeHidden()
})

test('Removing or lowering a group role you hold through membership warns when it is your last admin role', async ({
  page,
}) => {
  await page.goto('/access/groups')
  // Hannah, the mock session user, is a member of web-devs
  await page.getByRole('link', { name: 'web-devs' }).click()
  const groupModal = page.getByRole('dialog', { name: 'Group' })
  await groupModal
    .getByRole('row')
    .filter({ hasText: 'No roles assigned' })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await page.getByRole('menuitem', { name: 'Add silo role' }).click()
  const addModal = page.getByRole('dialog', { name: 'Add silo role' })
  await addModal.getByRole('radio', { name: /^Admin / }).click()
  await addModal.getByRole('button', { name: 'Add silo role' }).click()
  await expect(addModal).toBeHidden()

  const groupRoleRow = groupModal.getByRole('row').filter({ hasText: 'silo.admin' })
  const confirmDialog = page.getByRole('dialog', { name: 'Remove role assignment' })

  // her direct silo admin role still grants edit access, so no warning
  await groupRoleRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove silo role' }).click()
  await expect(confirmDialog).toBeVisible()
  await expect(confirmDialog).not.toContainText('remove your own')
  await expect(confirmDialog.getByRole('textbox')).toBeHidden()
  await confirmDialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirmDialog).toBeHidden()

  // lowering the group role needs no warning for the same reason
  const editForm = page.getByRole('dialog', { name: 'Edit silo role' })
  const demotionWarning = editForm.getByText(
    'This could remove your ability to manage silo roles.'
  )
  await groupRoleRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change silo role' }).click()
  await editForm.getByRole('radio', { name: /^Viewer / }).click()
  await expect(demotionWarning).toBeHidden()
  await expect(editForm.getByRole('textbox')).toBeHidden()
  await editForm.getByRole('button', { name: 'Cancel' }).click()
  await expect(editForm).toBeHidden()

  // remove her direct role, leaving web-devs as her only source of silo admin
  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await page.getByRole('tab', { name: 'Users' }).click()
  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  const userModal = page.getByRole('dialog', { name: 'User' })
  const directRow = userModal.getByRole('row').filter({ hasText: 'Direct' })
  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove silo role' }).click()
  // web-devs keeps her edit access, so this one needs no warning either
  await expect(confirmDialog).not.toContainText('remove your own')
  await confirmDialog.getByRole('button', { name: 'Confirm' }).click()
  await expect(directRow).toBeHidden()

  // now removing the group role warns and requires typing the group name
  await userModal
    .getByRole('row')
    .filter({ hasText: 'via web-devs' })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await page.getByRole('menuitem', { name: 'View group' }).click()
  await groupRoleRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove silo role' }).click()
  await expect(confirmDialog).toContainText('This could remove your own silo access.')
  const confirm = confirmDialog.getByRole('button', { name: 'Confirm' })
  await expect(confirm).toBeDisabled()
  await confirmDialog.getByRole('textbox').fill('web-devs')
  await expect(confirm).toBeEnabled()
  await confirmDialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirmDialog).toBeHidden()

  // lowering the group role now warns and requires the group name too
  await groupRoleRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change silo role' }).click()
  const update = editForm.getByRole('button', { name: 'Update role' })
  await expect(demotionWarning).toBeHidden()
  await editForm.getByRole('radio', { name: /^Viewer / }).click()
  await expect(demotionWarning).toBeVisible()
  await expect(update).toBeDisabled()
  await editForm.getByRole('textbox').fill('web-devs')
  await expect(update).toBeEnabled()
  await update.click()
  await expect(editForm).toBeHidden()
  await expect(groupModal.getByRole('row').filter({ hasText: 'silo.viewer' })).toBeVisible()

  // no longer a silo admin, so role actions are disabled
  await groupModal
    .getByRole('row')
    .filter({ hasText: 'silo.viewer' })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await expect(page.getByRole('menuitem', { name: 'Change silo role' })).toBeDisabled()
})

// changing your own role away from admin requires confirmation because you
// may not be able to undo it
test('Changing your own admin role requires typing your name', async ({ page }) => {
  await page.goto('/access/users')

  // Hannah Arendt is the mock session user and a silo admin
  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })
  const directRow = sideModal.getByRole('row').filter({ hasText: 'Direct' })
  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change silo role' }).click()
  const editForm = page.getByRole('dialog', { name: 'Edit silo role' })
  const update = editForm.getByRole('button', { name: 'Update role' })
  const warning = editForm.getByText('This could remove your ability to manage silo roles.')

  // nothing extra while admin stays selected
  await expect(warning).toBeHidden()
  await expect(editForm.getByRole('textbox')).toBeHidden()

  // picking a lower role adds the warning and the name field
  await editForm.getByRole('radio', { name: /^Viewer / }).click()
  await expect(warning).toBeVisible()
  await expect(update).toBeDisabled()
  await editForm.getByRole('textbox').fill('Hannah')
  await expect(update).toBeDisabled()
  await editForm.getByRole('textbox').fill('Hannah Arendt')
  await expect(update).toBeEnabled()
  await update.click()

  await expect(editForm).toBeHidden()
  await expect(directRow).toContainText('silo.viewer')

  // no longer a silo admin, so role actions are disabled without a navigation
  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Change silo role' })).toBeDisabled()
})

test('Silo Access root redirects to the Groups tab', async ({ page }) => {
  await page.goto('/access')
  await expect(page).toHaveURL(/\/access\/groups$/)
  await expect(page.getByRole('heading', { name: 'Silo Access' })).toBeVisible()
})

test('Show policy modal lists raw silo role assignments', async ({ page }) => {
  await page.goto('/access/groups')
  await page.getByRole('button', { name: 'Show policy' }).click()

  const dialog = page.getByRole('dialog', { name: 'Silo policy' })
  await expect(dialog).toBeVisible()
  const table = dialog.getByRole('table')

  // groups first, then users, each by name
  await expectRowVisible(table, {
    'User or group': 'real-estate-devs',
    Role: 'silo.collaborator',
  })
  await expectRowVisible(table, { 'User or group': 'Hannah Arendt', Role: 'silo.admin' })
  await expectRowVisible(table, { 'User or group': 'Jane Austen', Role: 'silo.viewer' })
  // leftover assignment of a deleted user, so it falls back to the ID
  await expectRowVisible(table, { 'User or group': deletedSiloUserId, Role: 'silo.viewer' })
  // only direct assignments: Hans Jonas is a silo collaborator via a group
  await expect(table.getByRole('row')).toHaveCount(5)

  // resolved identities are managed from the tabs, so they get no row actions
  await expect(table.getByRole('button', { name: 'Row actions' })).toHaveCount(1)

  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()

  // names link to the silo-scoped detail view
  await page.getByRole('button', { name: 'Show policy' }).click()
  await table.getByRole('link', { name: 'Hannah Arendt' }).click()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(/\/access\/users\/[0-9a-f-]+$/)
  await expect(page.getByRole('dialog', { name: 'User' })).toContainText('Hannah Arendt')
})

test('Show policy modal removes an unresolved role assignment', async ({ page }) => {
  await page.goto('/access/users')
  // the deleted user never shows up in the tabs
  await expect(page.getByRole('cell', { name: deletedSiloUserId })).toBeHidden()

  await page.getByRole('button', { name: 'Show policy' }).click()
  const dialog = page.getByRole('dialog', { name: 'Silo policy' })
  const row = dialog.getByRole('row').filter({ hasText: deletedSiloUserId })

  await row.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove silo role' }).click()
  const confirmDialog = page.getByRole('dialog', { name: 'Remove role assignment' })
  await expect(confirmDialog).toContainText(
    `Are you sure you want to remove the viewer role for ${deletedSiloUserId}?`
  )
  await confirmDialog.getByRole('button', { name: 'Confirm' }).click()

  await expect(row).toBeHidden()
  await expect(dialog.getByRole('table').getByRole('row')).toHaveCount(4)
})

test('Show policy modal disables removal for non-admins', async ({ browser }) => {
  const page = await getPageAsUser(browser, 'Jane Austen')
  await page.goto('/access/users')
  await page.getByRole('button', { name: 'Show policy' }).click()
  const dialog = page.getByRole('dialog', { name: 'Silo policy' })
  const row = dialog.getByRole('row').filter({ hasText: deletedSiloUserId })

  await row.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Remove silo role' })).toBeDisabled()
})
