/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

import { MiB } from '~/util/units'

import { MSW_FLAGS_COOKIE, MSW_USER_COOKIE, type MockFlag } from '../../mock-api/msw/util'

export * from '@playwright/test'

export async function forEach(
  loc: Locator,
  fn: (loc0: Locator, i: number) => Promise<void>
) {
  const count = await loc.count()
  for (let i = 0; i < count; i++) {
    await fn(loc.nth(i), i)
  }
}

export async function map<T>(
  loc: Locator,
  fn: (loc0: Locator, i: number) => Promise<T>
): Promise<T[]> {
  const result: T[] = []
  await forEach(loc, async (loc0, i) => {
    result.push(await fn(loc0, i))
  })
  return result
}

type Selector = string | Locator

const toLocator = (page: Page, selector: Selector): Locator =>
  typeof selector === 'string' ? page.locator(selector) : selector

export async function expectVisible(page: Page, selectors: Selector[]) {
  for (const selector of selectors) {
    await expect(toLocator(page, selector)).toBeVisible()
  }
}

export async function expectNotVisible(page: Page, selectors: Selector[]) {
  for (const selector of selectors) {
    await expect(toLocator(page, selector)).toBeHidden()
  }
}

/**
 * Locate the value cell next to a label in a PropertiesTable. The component
 * renders label/value as adjacent sibling elements in a CSS grid, so we use
 * the `+` combinator to hop from the label span to the value div. It's a
 * little fragile, but if the HTML changes, we can just update this once.
 */
export function propertiesTableValue(container: Locator, label: string) {
  return container.locator(`span:has-text("${label}") + div`)
}

// React Aria NumberInput can lose recent edits when the form re-renders. Commit
// via blur and poll with short intervals until the value sticks. We consider
// this safe for the e2es because it is working around the fact that Playwright
// interacts with the form much faster than a real user would.
export async function fillNumberInput(
  input: Locator,
  value: string,
  expectedValue: string = value
) {
  await expect
    .poll(
      async () => {
        await input.click()
        await input.fill(value)
        await input.blur()
        return input.inputValue()
      },
      { intervals: [100, 250, 500] }
    )
    .toBe(expectedValue)
}

/**
 * Fill a combobox and click a dropdown option. Scrolls the combobox toward the
 * center of the viewport first so the Floating UI anchored dropdown has room to
 * render on-screen. Without this, Safari/WebKit can place the dropdown outside
 * the viewport when the combobox is near the bottom of a tall form, causing
 * Playwright's click to fail.
 */
export async function fillAndSelectComboboxOption(
  input: Locator,
  page: Page,
  text: string,
  optionName: string
) {
  await input.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await input.fill(text)
  await page.getByRole('option', { name: optionName }).click()
}

export async function expectComboboxOptions(page: Page, options: string[]) {
  const selector = page.getByRole('option')
  await expect(selector).toHaveCount(options.length)
  for (const option of options) {
    await expect(page.getByRole('option', { name: option })).toBeVisible()
  }
}

// Technically this has type AsymmetricMatcher, which is not exported by
// Playwright and is (surprisingly) just Record<string, any>. Rather than use
// that, I think it's smarter to do the following in case they ever make the
// type more interesting; this will still do what it's supposed to.
type StringMatcher = ReturnType<typeof expect.stringMatching>

/**
 * Assert that a row matching `expectedRow` is present in `table`. The match
 * uses `objectContaining`, so `expectedRow` does not need to contain every
 * cell. Works by converting `table` to a list of objects where the keys are
 * header cell text and the values are row cell text.
 */
export async function expectRowVisible(
  table: Locator,
  expectedRow: Record<string, string | StringMatcher>
) {
  // locate by role rather than thead/tbody because MiniTable is divs with
  // table roles. header rows are the ones containing column headers
  const columnheader = table.page().getByRole('columnheader')
  const headerRowLoc = table.getByRole('row').filter({ has: columnheader })
  const bodyRowLoc = table.getByRole('row').filter({ hasNot: columnheader })

  // wait for header and rows to avoid flake town
  // unlike most things, waitFor has no timeout by default
  await headerRowLoc.first().waitFor({ timeout: 10_000 }) // nth=0 bc error if there's more than 1
  await bodyRowLoc.first().waitFor({ timeout: 10_000 })

  async function getRows() {
    // need to pull header keys every time because the whole page can change
    // while we're polling

    // filter out data-test-ignore is specifically for making the header cells
    // match up with the contents on the double-header utilization table
    const headerKeys = await headerRowLoc
      .last()
      .getByRole('columnheader')
      .and(table.page().locator(':not([data-test-ignore])'))
      .allTextContents()

    const rows = await map(bodyRowLoc, async (row) => {
      // accessible name would be better than cell text but it's not in yet
      // https://github.com/microsoft/playwright/issues/13517
      const textContents = await row.locator('role=cell').allTextContents()
      const rowPairs = textContents
        .map((text, i) => [headerKeys[i], text])
        // filter out empty header keys (e.g., checkbox or more button column)
        .filter(([headerKey]) => headerKey && headerKey.length > 0)
      return Object.fromEntries(rowPairs)
    })
    // console.log(rows)
    return rows
  }

  // wait up to 5s for the row to be there
  // https://playwright.dev/docs/test-assertions#polling
  await expect
    // poll slowly because getRows is slow. usually under 200ms but still
    .poll(getRows, { intervals: [500] })
    .toEqual(expect.arrayContaining([expect.objectContaining(expectedRow)]))
}

export async function stopInstance(page: Page) {
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await closeToast(page)
  // don't need to manually refresh because of polling
  await expect(page.getByText('statestopped')).toBeVisible()
}

/**
 * Assert that a toast with text matching `expectedText` is visible, then
 * dismiss that toast and wait for it to go away.
 */
export async function expectToast(page: Page, expectedText: string | RegExp) {
  await expect(page.getByTestId('Toasts')).toContainText(expectedText)
  // Dismiss the toast we matched, not whichever is first. An error test often
  // has a "creating..." toast followed closely by a result toast, and which one
  // is first depends on how fast the mock answers.
  const toast = page
    .getByTestId('Toasts')
    .locator(':scope > div')
    .filter({ hasText: expectedText })
    .first()
  await dismissToast(toast.getByRole('button', { name: 'Dismiss notification' }))
}

/**
 * Assert that a toast with text matching `expectedText` is not visible.
 */
export async function expectNoToast(page: Page, expectedText: string | RegExp) {
  await expect(page.getByTestId('Toasts')).not.toContainText(expectedText)
}

/** Close the first toast and wait for it to go away. */
export async function closeToast(page: Page) {
  await dismissToast(page.getByRole('button', { name: 'Dismiss notification' }).first())
}

/**
 * Click a toast's dismiss button and wait until the toast has left the DOM
 * (after its exit animation), so it can't cover what the test clicks next.
 * Hold the element, not the locator: a toast arriving in between would change
 * what the locator points to.
 */
async function dismissToast(button: Locator) {
  // elementHandle waits for a match and throws on timeout, so it's never null
  const handle = (await button.elementHandle())!
  await handle.click().catch(async (e) => {
    // the toast timed out and left on its own before the click landed
    if (await handle.evaluate((el) => el.isConnected)) throw e
  })
  await handle.waitForElementState('hidden')
}

/**
 * This will not work in Safari, which forbids clipboard reading without a user interaction.
 */
export const clipboardText = async (page: Page) =>
  page.evaluate(() => navigator.clipboard.readText())

export const clickRowActions = async (page: Page, name: string) => {
  await page
    .getByRole('row', { name, exact: false })
    .getByRole('button', { name: 'Row actions' })
    .click()
}

/** Select row by `rowName`, click the row actions button, and click `actionName` */
export async function clickRowAction(page: Page, rowName: string, actionName: string) {
  await clickRowActions(page, rowName)
  await page.getByRole('menuitem', { name: actionName }).click()
}

/**
 * Select an option from a dropdown
 * labelLocator can either be the dropdown's label text or a more elaborate Locator
 * optionLocator can either be the dropdown's option text or a more elaborate Locator
 * */
export async function selectOption(
  page: Page,
  labelLocator: string | Locator,
  optionLocator: string | Locator
) {
  if (typeof labelLocator === 'string') {
    await page.getByLabel(labelLocator, { exact: true }).click()
  } else {
    await labelLocator.click()
  }
  if (typeof optionLocator === 'string') {
    await page.getByRole('option', { name: optionLocator, exact: true }).click()
  } else {
    await optionLocator.click()
  }
}

function cookie(name: string, value: string) {
  return { name, value, domain: 'localhost', path: '/' }
}

export async function getPageAsUser(
  browser: Browser,
  user: string,
  // fleet-level overrides; see mockFlags in mock-api/msw/util.ts
  flags: MockFlag[] = []
): Promise<Page> {
  const browserContext = await browser.newContext()
  const cookies = [cookie(MSW_USER_COOKIE, user)]
  if (flags.length) {
    cookies.push(cookie(MSW_FLAGS_COOKIE, flags.join(',')))
  }
  await browserContext.addCookies(cookies)
  return await browserContext.newPage()
}

/**
 * Assert that the item is visible and in the viewport but obscured by something
 * else, as indicated by it not being clickable. In order to avoid false
 * positives where something is not clickable due to it being not attached or
 * something, we assert visible and in viewport first.
 */
export async function expectObscured(locator: Locator) {
  // counterintuitively, expect visible does not mean actually visible, it just
  // means attached and not having display: none
  await expect(locator).toBeVisible()
  await expect(locator).toBeInViewport()

  // Attempt click with `trial: true`, which means only the actionability checks
  // run but the click does not actually happen. Short timeout means this will
  // fail fast if not clickable.
  await expect(
    async () => await locator.click({ trial: true, timeout: 50 })
  ).rejects.toThrow(/Timeout 50ms exceeded/)
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const bigFile = Buffer.alloc(3 * MiB, 'a')
const smallFile = Buffer.alloc(0.1 * MiB, 'a')

export async function chooseFile(input: Locator, size: 'large' | 'small' = 'large') {
  await input.setInputFiles({
    name: 'my-image.iso',
    mimeType: 'application/octet-stream',
    // fill with nonzero content, otherwise we'll skip the whole thing, which
    // makes the test too fast for playwright to catch anything
    buffer: size === 'large' ? bigFile : smallFile,
  })
}

export async function expectScrollTop(page: Page, expected: number) {
  const getScrollTop = () => page.evaluate(() => window.scrollY)
  await expect.poll(getScrollTop).toBe(expected)
}

export async function scrollTo(page: Page, to: number) {
  await page.evaluate(async (to) => {
    // If a web font finishes loading after the scroll, the text above the
    // viewport reflows and scroll anchoring shifts scrollY by a few pixels
    await document.fonts.ready
    window.scrollTo(0, to)
  }, to)
}

export async function addTlsCert(page: Page) {
  await page.getByRole('button', { name: 'Add TLS certificate' }).click()
  await page
    .getByRole('dialog', { name: 'Add TLS certificate' })
    .getByRole('textbox', { name: 'Name' })
    .fill('test-cert')
  await chooseFile(page.getByLabel('Cert', { exact: true }), 'small')
  await chooseFile(page.getByLabel('Key'), 'small')
  await page.getByRole('button', { name: 'Add Certificate' }).click()
}

/**
 * Assert that a console message matching `msg` was logged (optionally at a
 * given level). Skips on Firefox because Playwright's `page.consoleMessages()`
 * drops real console output there and only returns React profiling entries.
 */
export async function expectConsoleMessage(page: Page, msg: string, type?: string) {
  if (test.info().project.name === 'firefox') return
  const messages = await page.consoleMessages()
  const match = messages.find((m) => m.text().includes(msg))
  expect(match, `expected console message containing "${msg}"`).toBeTruthy()
  if (type) expect(match!.type()).toBe(type)
}

/** Assert that no console message matching `msg` was logged. Skips on Firefox. */
export async function expectNoConsoleMessage(page: Page, msg: string) {
  if (test.info().project.name === 'firefox') return
  const messages = await page.consoleMessages()
  const match = messages.find((m) => m.text().includes(msg))
  expect(match, `expected no console message containing "${msg}"`).toBeFalsy()
}
