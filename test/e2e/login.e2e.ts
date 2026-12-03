/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { expect, test } from './utils'

test.describe('login', () => {
  test('with valid credentials redirects', async ({ page }) => {
    await page.goto('/login/default-silo/local')

    await page.fill('input[name=username]', 'abc')
    await page.fill('input[name=password]', 'def')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL('/projects')

    // Visual snapshot of projects page after login
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible()
  })

  test('with redirect_uri param redirects to last page', async ({ page }) => {
    await page.goto(
      '/login/default-silo/local?redirect_uri=%2Fprojects%2Fmock-project%2Finstances'
    )
    await page.fill('input[name=username]', 'abc')
    await page.fill('input[name=password]', 'def')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL('/projects/mock-project/instances')
  })

  test('with valid credentials shows error', async ({ page }) => {
    await page.goto('/login/default-silo/local')
    await page.fill('input[name=username]', 'abc')
    await page.fill('input[name=password]', 'bad') // the Bad Password
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Could not sign in')).toBeVisible()
  })

  test('shows agreement text before the login form (when configured)', async ({ page }) => {
    await page.goto('/login/maze-war/local')

    const agreement = page.getByRole('region', { name: 'Login agreement' })
    await expect(agreement).toContainText('authorized use only')
    // ensure line breaks are preserved
    await expect(agreement).toContainText('consent to the following conditions:\n\n1.')
    await expect(page.getByPlaceholder('Username')).toBeHidden()

    await page.getByRole('button', { name: 'I agree' }).click()

    await expect(agreement).toBeHidden()
    await expect(page.getByPlaceholder('Username')).toBeFocused()
    await page.getByPlaceholder('Username').fill('abc')
    await page.getByPlaceholder('Password').fill('def')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL('/projects')
  })

  test('goes straight to the form when without agreement text', async ({ page }) => {
    await page.goto('/login/default-silo/local')
    await expect(page.getByPlaceholder('Username')).toBeVisible()
    await expect(page.getByPlaceholder('Username')).not.toBeFocused()
    await expect(page.getByRole('region', { name: 'Login agreement' })).toBeHidden()
  })

  test('blocks login when the agreement text fails to load', async ({ page }) => {
    await page.goto('/login/error-503/local')
    await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible()
    await expect(page.getByPlaceholder('Username')).toBeHidden()
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeHidden()
  })
})
