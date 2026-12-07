/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { deletedSiloUserId, user1, user2, user5 } from '@oxide/api-mocks'

import { expect, expectRowVisible, getPageAsUser, test, type Page } from './utils'

const usersUrl = '/projects/mock-project/access/users'
const groupsUrl = '/projects/mock-project/access/groups'

const closeSideModal = (page: Page) =>
  page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()

test('Project Users tab shows effective roles across silo, project, and groups', async ({
  page,
}) => {
  await page.goto('/projects/mock-project')
  await page.getByRole('link', { name: 'Project Access' }).click()
  await expect(page).toHaveURL(/\/projects\/mock-project\/access\/groups$/)
  await expect(page.getByRole('heading', { name: 'Project Access' })).toBeVisible()
  await page.getByRole('tab', { name: 'Users' }).click()
  await expect(page).toHaveURL(/\/projects\/mock-project\/access\/users$/)

  const table = page.getByRole('table')

  // the strongest role from any scope or group is shown, labeled with its scope
  await expectRowVisible(table, {
    Name: 'Hannah Arendt',
    Role: 'silo.admin',
    Groups: 'kernel-devs+1',
  })
  await expectRowVisible(table, { Name: 'Jacob Klein', Role: 'project.collaborator' })
  await expectRowVisible(table, {
    Name: 'Herbert Marcuse',
    Role: 'project.limited_collaborator',
  })
  await expectRowVisible(table, {
    Name: 'Hans Jonas',
    Role: 'silo.collaborator',
    Groups: 'real-estate-devs',
  })
  // every silo user is listed, including those with no access
  await expectRowVisible(table, { Name: 'Simone de Beauvoir', Role: '—', Groups: '—' })

  // inherited role names its source group
  const hansRow = table.getByRole('row', { name: 'Hans Jonas', exact: false })
  await hansRow.getByRole('button', { name: 'Tip' }).hover()
  await expect(page.getByRole('tooltip')).toContainText('via real-estate-devs')
})

test('Add, change, and remove a project role from the user details side modal', async ({
  page,
}) => {
  await page.goto(usersUrl)
  const table = page.getByRole('table')

  await page.getByRole('link', { name: 'Simone de Beauvoir' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })

  // Simone has no role anywhere, so only Add is offered
  const emptyRow = sideModal.getByRole('row').filter({ hasText: 'No roles assigned' })
  await emptyRow.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Change project role' })).toBeHidden()
  await expect(page.getByRole('menuitem', { name: 'Remove project role' })).toBeHidden()
  await page.getByRole('menuitem', { name: 'Add project role' }).click()
  const addModal = page.getByRole('dialog', { name: 'Add project role' })
  await expect(addModal).toContainText('Simone de Beauvoir')
  await addModal.getByRole('radio', { name: /^Collaborator / }).click()
  await addModal.getByRole('button', { name: 'Add project role' }).click()
  const directRow = sideModal.getByRole('row').filter({ hasText: 'Direct' })
  await expect(directRow).toContainText('project.collaborator')

  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change project role' }).click()
  const editModal = page.getByRole('dialog', { name: 'Edit project role' })
  await expect(editModal.getByRole('radio', { name: /^Collaborator / })).toBeChecked()
  await editModal.getByRole('radio', { name: /^Viewer / }).click()
  await editModal.getByRole('button', { name: 'Update role' }).click()
  await expect(directRow).toContainText('project.viewer')

  // the Users table reflects the change once the side modal closes
  await closeSideModal(page)
  await expectRowVisible(table, { Name: 'Simone de Beauvoir', Role: 'project.viewer' })

  await page.getByRole('link', { name: 'Simone de Beauvoir' }).click()
  await directRow.getByRole('button', { name: 'Row actions' }).click()
  const removeRole = page.getByRole('menuitem', { name: 'Remove project role' })
  await expect(removeRole).toHaveClass(/destructive/)
  await removeRole.click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(emptyRow).toBeVisible()
  await closeSideModal(page)
  await expectRowVisible(table, { Name: 'Simone de Beauvoir', Role: '—' })
})

// https://github.com/oxidecomputer/console/issues/3481
test('Role changes keep roles assigned outside the console', async ({ page }) => {
  await page.goto(usersUrl)
  await page.getByRole('link', { name: 'Simone de Beauvoir' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })
  // Simulate a role assignment from outside the console (e.g., the CLI) with a
  // request from the API client the app puts on window. It has to be done this
  // way because the server lives inside the page. The policy in the query cache
  // remains out of date.
  const assignOutside = (identityId: string) =>
    page.evaluate(async (identityId) => {
      const path = { project: 'mock-project' }
      const view = await window.oxide.projectPolicyView({ path })
      if (view.type !== 'success') throw new Error('policy fetch failed')
      const assignment = {
        identityId,
        identityType: 'silo_user',
        roleName: 'viewer',
      } as const
      const body = { roleAssignments: [...view.data.roleAssignments, assignment] }
      const update = await window.oxide.projectPolicyUpdate({ path, body })
      if (update.type !== 'success') throw new Error('policy update failed')
    }, identityId)

  // add
  const emptyRow = sideModal.getByRole('row').filter({ hasText: 'No roles assigned' })
  await emptyRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Add project role' }).click()
  const addModal = page.getByRole('dialog', { name: 'Add project role' })
  await addModal.getByRole('radio', { name: /^Collaborator / }).click()
  await assignOutside(user2.id)
  await addModal.getByRole('button', { name: 'Add project role' }).click()
  const directRow = sideModal.getByRole('row').filter({ hasText: 'Direct' })
  await expect(directRow).toContainText('project.collaborator')

  // change
  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change project role' }).click()
  const editModal = page.getByRole('dialog', { name: 'Edit project role' })
  await editModal.getByRole('radio', { name: /^Viewer / }).click()
  await assignOutside(user5.id)
  await editModal.getByRole('button', { name: 'Update role' }).click()
  await expect(directRow).toContainText('project.viewer')

  // remove
  await directRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove project role' }).click()
  await assignOutside(user1.id)
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(emptyRow).toBeVisible()

  await closeSideModal(page)
  await page.getByRole('button', { name: 'Show policy' }).click()
  const policyTable = page
    .getByRole('dialog', { name: 'Project policy' })
    .getByRole('table')
  for (const name of ['Hans Jonas', 'Jane Austen', 'Hannah Arendt']) {
    await expectRowVisible(policyTable, { 'User or group': name, Role: 'project.viewer' })
  }
})

test('Roles from the silo or a group cannot be edited on the project page', async ({
  page,
}) => {
  await page.goto(usersUrl)

  // Hannah has a direct silo role
  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })
  const siloRow = sideModal.getByRole('row').filter({ hasText: 'silo.admin' })
  await siloRow.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Change silo role' })).toBeDisabled()
  const removeSilo = page.getByRole('menuitem', { name: 'Remove silo role' })
  await expect(removeSilo).toBeDisabled()
  await expect(removeSilo).not.toHaveClass(/destructive/)
  await removeSilo.hover()
  await expect(page.getByRole('tooltip')).toHaveText('This role comes from the silo policy')
  await page.keyboard.press('Escape')

  // a direct project role can still be added, from a row below the others
  const missingRow = sideModal
    .getByRole('row')
    .filter({ hasText: 'No direct project role' })
  await expect(sideModal.getByRole('table').first().getByRole('row').last()).toContainText(
    'No direct project role'
  )
  await missingRow.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Add project role' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await closeSideModal(page)

  // Hans's only role comes from a group
  await page.getByRole('link', { name: 'Hans Jonas' }).click()
  const viaRow = sideModal.getByRole('row').filter({ hasText: 'via real-estate-devs' })
  await viaRow.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'View group' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Remove project role' })).toBeHidden()
  await page.keyboard.press('Escape')
  await missingRow.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Add project role' })).toBeEnabled()
})

test('User details side modal offers role actions by scope and source', async ({
  page,
}) => {
  await page.goto(usersUrl)
  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })
  await expect(sideModal.getByRole('link', { name: 'Project Roles' })).toHaveAttribute(
    'href',
    'https://docs.oxide.computer/guides/configuring-access#_project'
  )

  // a direct silo role can't be removed from the project page
  const siloRow = sideModal.getByRole('row').filter({ hasText: 'silo.admin' })
  await siloRow.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Change silo role' })).toBeDisabled()
  const removeSilo = page.getByRole('menuitem', { name: 'Remove silo role' })
  await expect(removeSilo).toBeDisabled()
  await page.keyboard.press('Escape')

  // give Hannah a direct project role
  const missingRow = sideModal
    .getByRole('row')
    .filter({ hasText: 'No direct project role' })
  await missingRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Add project role' }).click()
  const addModal = page.getByRole('dialog', { name: 'Add project role' })
  await addModal.getByRole('radio', { name: /^Viewer / }).click()
  await addModal.getByRole('button', { name: 'Add project role' }).click()
  await expect(addModal).toBeHidden()
  await expect(missingRow).toBeHidden()

  const projectRow = sideModal
    .getByRole('row')
    .filter({ hasText: 'project.' })
    .filter({ hasText: 'Direct' })
  await expect(projectRow).toContainText('project.viewer')
  await projectRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change project role' }).click()
  const editModal = page.getByRole('dialog', { name: 'Edit project role' })
  await editModal.getByRole('radio', { name: /^Admin / }).click()
  await editModal.getByRole('button', { name: 'Update role' }).click()
  await expect(editModal).toBeHidden()
  await expect(projectRow).toContainText('project.admin')

  await projectRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove project role' }).click()
  // Hannah's silo admin role still lets her manage project roles, so removing
  // her own project admin role skips the warning and the name field
  const confirmDialog = page.getByRole('dialog', { name: 'Remove role assignment' })
  await expect(confirmDialog).toBeVisible()
  await expect(confirmDialog).not.toContainText('remove your own')
  await expect(confirmDialog.getByRole('textbox')).toBeHidden()
  await confirmDialog.getByRole('button', { name: 'Confirm' }).click()
  await expect(projectRow).toBeHidden()
  await expect(sideModal).toBeVisible()

  // group memberships link to their group details
  await sideModal
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: 'kernel-devs', exact: true }) })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await page.getByRole('menuitem', { name: 'View group' }).click()
  await expect(page).toHaveURL(/\/projects\/mock-project\/access\/groups\/[0-9a-f-]+$/)
  await expect(page.getByRole('dialog', { name: 'Group' })).toContainText('kernel-devs')
})

test('Add a project role from the group details side modal', async ({ page }) => {
  await page.goto(groupsUrl)

  // web-devs has no role anywhere, so the empty row offers Add
  await page.getByRole('link', { name: 'web-devs' }).click()
  const sideModal = page.getByRole('dialog', { name: 'Group' })
  const emptyRow = sideModal.getByRole('row').filter({ hasText: 'No roles assigned' })
  await emptyRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Add project role' }).click()
  const addModal = page.getByRole('dialog', { name: 'Add project role' })
  await addModal.getByRole('radio', { name: /^Viewer / }).click()
  await addModal.getByRole('button', { name: 'Add project role' }).click()
  await expect(addModal).toBeHidden()
  await expect(
    sideModal.getByRole('row').filter({ hasText: 'project.viewer' })
  ).toBeVisible()
  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()

  // real-estate-devs has only a silo role, which can't be edited here
  await page.getByRole('link', { name: 'real-estate-devs' }).click()
  const siloRow = sideModal.getByRole('row').filter({ hasText: 'silo.collaborator' })
  await siloRow.getByRole('button', { name: 'Row actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Change silo role' })).toBeDisabled()
  await expect(page.getByRole('menuitem', { name: 'Remove silo role' })).toBeDisabled()
  await expect(page.getByRole('menuitem', { name: 'Add project role' })).toBeHidden()
  await page.keyboard.press('Escape')

  // a row below it offers to add a project role
  await sideModal
    .getByRole('row')
    .filter({ hasText: 'No direct project role' })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await page.getByRole('menuitem', { name: 'Add project role' }).click()
  await expect(page.getByRole('dialog', { name: 'Add project role' })).toBeVisible()
})

test('Removing your own non-admin role skips the self-removal warning', async ({
  page,
}) => {
  await page.goto(usersUrl)
  const table = page.getByRole('table')

  // Hannah is the current user; give her a project viewer role, then remove it
  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })
  await sideModal
    .getByRole('row')
    .filter({ hasText: 'No direct project role' })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await page.getByRole('menuitem', { name: 'Add project role' }).click()
  const addModal = page.getByRole('dialog', { name: 'Add project role' })
  await addModal.getByRole('radio', { name: /^Viewer / }).click()
  await addModal.getByRole('button', { name: 'Add project role' }).click()
  await expect(addModal).toBeHidden()

  const projectRow = sideModal
    .getByRole('row')
    .filter({ hasText: 'project.' })
    .filter({ hasText: 'Direct' })
  await projectRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Remove project role' }).click()
  const confirmDialog = page.getByRole('dialog', { name: 'Remove role assignment' })
  await expect(confirmDialog).toBeVisible()
  await expect(confirmDialog).not.toContainText('remove your own')
  await expect(confirmDialog.getByRole('textbox')).toBeHidden()
  await confirmDialog.getByRole('button', { name: 'Confirm' }).click()
  await expect(confirmDialog).toBeHidden()
  await expect(projectRow).toBeHidden()

  // the stronger silo role stays effective throughout
  await closeSideModal(page)
  await expectRowVisible(table, { Name: 'Hannah Arendt', Role: 'silo.admin' })
})

test('Lowering your own admin role skips the warning if you keep edit access', async ({
  page,
}) => {
  await page.goto(usersUrl)

  // Hannah is the current user and a silo admin; give her project admin too
  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  const sideModal = page.getByRole('dialog', { name: 'User' })
  await sideModal
    .getByRole('row')
    .filter({ hasText: 'No direct project role' })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await page.getByRole('menuitem', { name: 'Add project role' }).click()
  const addModal = page.getByRole('dialog', { name: 'Add project role' })
  await addModal.getByRole('radio', { name: /^Admin / }).click()
  await addModal.getByRole('button', { name: 'Add project role' }).click()
  await expect(addModal).toBeHidden()

  // her silo admin role still lets her manage project roles, so lowering her
  // project admin role needs no extra confirmation
  const projectRow = sideModal
    .getByRole('row')
    .filter({ hasText: 'project.' })
    .filter({ hasText: 'Direct' })
  await projectRow.getByRole('button', { name: 'Row actions' }).click()
  await page.getByRole('menuitem', { name: 'Change project role' }).click()
  const editModal = page.getByRole('dialog', { name: 'Edit project role' })
  await editModal.getByRole('radio', { name: /^Viewer / }).click()
  await expect(editModal).not.toContainText('remove your ability')
  await expect(editModal.getByRole('textbox')).toBeHidden()
  await editModal.getByRole('button', { name: 'Update role' }).click()
  await expect(editModal).toBeHidden()
  await expect(projectRow).toContainText('project.viewer')
})

test('Non-admin cannot change or remove project roles', async ({ browser }) => {
  // Jacob Klein is only a project collaborator (not project admin or silo
  // collaborator/admin), so he lacks `modify` on the project and can't edit role
  // assignments. Both side modal actions should be disabled with an explanation.
  const page = await getPageAsUser(browser, 'Jacob Klein')
  await page.goto(usersUrl)
  await expect(page.getByRole('heading', { name: 'Project Access' })).toBeVisible()

  await page.getByRole('link', { name: 'Herbert Marcuse' }).click()
  await page
    .getByRole('dialog', { name: 'User' })
    .getByRole('row')
    .filter({ hasText: 'Direct' })
    .getByRole('button', { name: 'Row actions' })
    .click()

  const changeRole = page.getByRole('menuitem', { name: 'Change project role' })
  await expect(changeRole).toBeDisabled()
  await changeRole.hover()
  await expect(page.getByRole('tooltip')).toHaveText(
    "You don't have permission to change project roles"
  )

  const removeRole = page.getByRole('menuitem', { name: 'Remove project role' })
  await expect(removeRole).toBeDisabled()
  await removeRole.hover()
  await expect(page.getByRole('tooltip')).toHaveText(
    "You don't have permission to remove project roles"
  )
  await page.keyboard.press('Escape')
  await closeSideModal(page)

  // a silo role can't be edited here by anyone, so the reason is the same as
  // for an admin
  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  await page
    .getByRole('dialog', { name: 'User' })
    .getByRole('row')
    .filter({ hasText: 'silo.admin' })
    .getByRole('button', { name: 'Row actions' })
    .click()
  const changeSilo = page.getByRole('menuitem', { name: 'Change silo role' })
  await expect(changeSilo).toBeDisabled()
  await changeSilo.hover()
  await expect(page.getByRole('tooltip')).toHaveText('This role comes from the silo policy')
})

test('Project user details side modal shows silo and project roles', async ({ page }) => {
  await page.goto(usersUrl)

  await page.getByRole('link', { name: 'Hannah Arendt' }).click()
  await expect(page).toHaveURL(/\/projects\/mock-project\/access\/users\/[0-9a-f-]+$/)
  const modal = page.getByRole('dialog')
  await expect(modal).toBeVisible()

  // the silo admin role outranks her project role from kernel-devs
  await expect(modal.getByLabel('Properties table')).toContainText(
    'Effective rolesilo.admin'
  )
  await expect(modal.getByRole('row').filter({ hasText: 'silo.admin' })).toContainText(
    'Direct'
  )
  await expect(modal.getByRole('row').filter({ hasText: 'project.viewer' })).toContainText(
    'via kernel-devs'
  )
  // exact, since a role row also reads "via kernel-devs"
  await expect(modal.getByRole('cell', { name: 'kernel-devs', exact: true })).toBeVisible()
  await expect(modal.getByRole('cell', { name: 'web-devs', exact: true })).toBeVisible()

  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await expect(modal).toBeHidden()
  await expect(page).toHaveURL(/\/projects\/mock-project\/access\/users$/)
})

test('Project Groups tab shows and edits group roles', async ({ page }) => {
  await page.goto(usersUrl)
  await page.getByRole('tab', { name: 'Groups' }).click()
  await expect(page).toHaveURL(/\/projects\/mock-project\/access\/groups$/)

  const table = page.getByRole('table')
  await expectRowVisible(table, {
    Name: 'real-estate-devs',
    Role: 'silo.collaborator',
    Users: '2',
  })
  await expectRowVisible(table, { Name: 'kernel-devs', Role: 'project.viewer', Users: '1' })
  await expectRowVisible(table, { Name: 'web-devs', Role: '—', Users: '1' })

  // change kernel-devs' direct project role
  await page.getByRole('link', { name: 'kernel-devs' }).click()
  await page
    .getByRole('dialog', { name: 'Group' })
    .getByRole('row')
    .filter({ hasText: 'project.viewer' })
    .getByRole('button', { name: 'Row actions' })
    .click()
  await page.getByRole('menuitem', { name: 'Change project role' }).click()
  const editModal = page.getByRole('dialog', { name: 'Edit project role' })
  await expect(editModal.getByRole('radio', { name: /^Viewer / })).toBeChecked()
  await editModal.getByRole('radio', { name: /^Collaborator / }).click()
  await editModal.getByRole('button', { name: 'Update role' }).click()
  await expect(editModal).toBeHidden()
  await closeSideModal(page)
  await expectRowVisible(table, { Name: 'kernel-devs', Role: 'project.collaborator' })

  // group detail modal
  await page.getByRole('link', { name: 'real-estate-devs' }).click()
  await expect(page).toHaveURL(/\/projects\/mock-project\/access\/groups\/[0-9a-f-]+$/)
  const modal = page.getByRole('dialog')
  await expect(
    modal.getByRole('row').filter({ hasText: 'silo.collaborator' })
  ).toBeVisible()
  await expect(modal.getByRole('cell', { name: 'Hans Jonas' })).toBeVisible()
  await expect(modal.getByRole('cell', { name: 'Jane Austen' })).toBeVisible()
  await closeSideModal(page)
  await expect(page).toHaveURL(new RegExp(`${groupsUrl}$`))
})

test('Project Access root redirects to the Groups tab', async ({ page }) => {
  await page.goto('/projects/mock-project/access')
  await expect(page).toHaveURL(/\/projects\/mock-project\/access\/groups$/)
  await expect(page.getByRole('heading', { name: 'Project Access' })).toBeVisible()
})

test('Show policy modal lists raw project role assignments', async ({ page }) => {
  await page.goto(groupsUrl)
  await page.getByRole('button', { name: 'Show policy' }).click()

  const dialog = page.getByRole('dialog', { name: 'Project policy' })
  await expect(dialog).toBeVisible()
  const table = dialog.getByRole('table')

  await expectRowVisible(table, { 'User or group': 'kernel-devs', Role: 'project.viewer' })
  await expectRowVisible(table, {
    'User or group': 'Jacob Klein',
    Role: 'project.collaborator',
  })
  await expectRowVisible(table, {
    'User or group': 'Herbert Marcuse',
    Role: 'project.limited_collaborator',
  })
  // deleted user: name can't be resolved, so the ID is shown
  await expectRowVisible(table, {
    'User or group': deletedSiloUserId,
    Role: 'project.viewer',
  })
  // silo roles are not part of the project policy
  await expect(table.getByRole('row')).toHaveCount(5)

  // names link to the detail view in the same scope
  await table.getByRole('link', { name: 'kernel-devs' }).click()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(/\/projects\/mock-project\/access\/groups\/[0-9a-f-]+$/)
  await expect(page.getByRole('dialog', { name: 'Group' })).toContainText('kernel-devs')

  // a user link goes to the Users tab, and the unresolved ID is not a link
  await closeSideModal(page)
  await page.getByRole('button', { name: 'Show policy' }).click()
  await expect(table.getByRole('link', { name: deletedSiloUserId })).toBeHidden()
  await table.getByRole('link', { name: 'Jacob Klein' }).click()
  await expect(page).toHaveURL(/\/projects\/mock-project\/access\/users\/[0-9a-f-]+$/)
  await expect(page.getByRole('dialog', { name: 'User' })).toContainText('Jacob Klein')
})
