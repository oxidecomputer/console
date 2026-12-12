/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { expect, test } from '@playwright/test'

import {
  addTlsCert,
  chooseFile,
  clickRowAction,
  closeToast,
  expectNotVisible,
  expectRowVisible,
  expectToast,
  expectVisible,
  getPageAsUser,
  propertiesTableValue,
} from './utils'

// Self-signed cert whose SANs cover other-silo.sys.placeholder; notAfter
// is 2036, so neither the mismatch nor expiry notice should fire.
const validCertPem = `-----BEGIN CERTIFICATE-----
MIIDCTCCAfGgAwIBAgIJANXWazDy6XofMA0GCSqGSIb3DQEBCwUAMCUxIzAhBgNV
BAMMGm90aGVyLXNpbG8uc3lzLnBsYWNlaG9sZGVyMB4XDTI2MDUyMTExMTQyNVoX
DTM2MDUxODExMTQyNVowJTEjMCEGA1UEAwwab3RoZXItc2lsby5zeXMucGxhY2Vo
b2xkZXIwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQDI3sD73Xxa3gUN
2cdgTYtOrmLubg19yBqs24m11PbTR8mUnPcgMLGS4EUsJax3IjYHoDTWa8BnKMO+
ECYL3FlwUlabvnendefrDSgS8RFjFNdNBULVfDkyNvRVClfl9z2/T7T+OrDqnO55
jfXGh5hVi2hUw2oZY5IMtGiinALisl9N4hE2GCeJ+xJs9XZbCjyuGW1V6TK8domR
SQ/a92KnM7zmHb3ed+sqJ5w9DOReb0JFw7E50h0DttswoZvpeqVWIjnv1n9+Q3Ef
izyWukmWMLnWbL0sZ4IzPbgoxa0nhW/cpmH2WOVfq6PiiAJ5lz5aVKtRdXyBllNm
KxMJFaRjAgMBAAGjPDA6MDgGA1UdEQQxMC+CGm90aGVyLXNpbG8uc3lzLnBsYWNl
aG9sZGVyghEqLnN5cy5wbGFjZWhvbGRlcjANBgkqhkiG9w0BAQsFAAOCAQEAnv7Q
9Ye1CN0rzfS48rrKdKinsotnI9qLTCa8Yds+aGUy4Zc1+L0JOoaf++JxIruEAIEB
QTw/K5BTTYrMtH+Z1j8oBNobz7nmqViQc1TZzbAbpLEoIDhORcR4Bfd1nFhoys44
NuLQj2nBT4+esIq1Stnne6yWaMRGS7b4ST2fiw3YECPxZjSwDW81uis+RdvIsrRt
5oN46xZ08uBYvjGv09FDS2eFlMxxg7v92qWvlUWDjqXgMYPTdT1lC9jT5afV3auE
v79HkG0vgIb5q/KyEnpHs3NnJxBaxLH7+i8aEXD7235RNjROzRHTvGaTBkJQVk9X
cx0yc+u9JD4kNu9aOA==
-----END CERTIFICATE-----`

// Self-signed cert with CN=test.example.com and SANs that won't match
// other-silo.sys.*; notAfter is 2025-11-27, i.e. already expired.
const expiredCertPem = `-----BEGIN CERTIFICATE-----
MIIDbjCCAlagAwIBAgIUVF36cv2UevtKOGWP3GNV1h+TpScwDQYJKoZIhvcNAQEL
BQAwGzEZMBcGA1UEAwwQdGVzdC5leGFtcGxlLmNvbTAeFw0yNDExMjcxNDE4MTha
Fw0yNTExMjcxNDE4MThaMBsxGTAXBgNVBAMMEHRlc3QuZXhhbXBsZS5jb20wggEi
MA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQC0cBavU9cnrTY7CaOsHdfzr7e4
mT7eRCGJa1jmuGeADGIs1IcMr/7jgiKS/1P69SehfqpFWXKAYn5OH+ickZfs55AB
uyfh+KogmTkX6I40CnP9GohfgAaDVr119a2kdJNvinsCjNGfulMBYiw+sJBp4l/c
zQRYMXaMk1ARKBgUuVZHZXnkWQKjp/GAQjVsUjl/dnBVeUuS4/0OVTLL8U6mGzdy
f5s03bpBLOOJ9Owg1We5urYA6glCvvMh1VhBPsCnHFj6aYLnnWpJkVuJEKA+znEU
U2n6T0bQorzVnn5ROtAn3ao4sGIVMbMeIaEvUt3zyVk+gtUvqSTPChFde6/LAgMB
AAGjgakwgaYwHQYDVR0OBBYEFFzp73YRPxxu4bTQvmJy5rqHNXh7MB8GA1UdIwQY
MBaAFFzp73YRPxxu4bTQvmJy5rqHNXh7MA8GA1UdEwEB/wQFMAMBAf8wUwYDVR0R
BEwwSoIQdGVzdC5leGFtcGxlLmNvbYISKi50ZXN0LmV4YW1wbGUuY29tghEqLmRl
di5leGFtcGxlLmNvbYIJbG9jYWxob3N0hwR/AAABMA0GCSqGSIb3DQEBCwUAA4IB
AQCstbMiTwHuSlwuUslV9SxewdxTtKAjNgUnCn1Jv7hs44wNTBqvMzDq2HB26wRR
Onbt6gReOj9GdSRmJPNcgouaAGJWCXuaZPs34LgRJir6Z0FVcK7/O3SqfTOg3tJg
gzg4xmtzXc7Im4VgvaLS5iXCOvUaKf/rXeYDa3r37EF+vyzcETt5bXwtU8BBFvVT
JfPDla5lYv0h9Z+XsYEAqtbChdy+fVuHnF+EygZCT9KVFBPWQrsaF1Qc/CvP/+LM
CrdLoB+2pkWbX075tv8LIbL2dW5Gzyw+lU6lzPL9Vikm3QXGRklKHA4SVuZ3F9tr
wPRLWb4aPmo1COkgvg3Moqdw
-----END CERTIFICATE-----`

test('Create silo', async ({ page }) => {
  await page.goto('/system/silos')

  await expectVisible(page, ['role=heading[name*="Silos"]'])
  const table = page.locator('role=table')
  await expectRowVisible(table, {
    name: 'maze-war',
    'Identity mode': 'saml jit',
  })
  await expect(page.getByText('Feb 28, 202312:00 AM')).toBeVisible()

  await page.click('role=link[name="New silo"]')

  const modal = page.getByRole('dialog', { name: 'Create silo' })
  await expect(modal).toBeVisible()

  // fill out form
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('other-silo')
  await page.getByRole('textbox', { name: 'Description' }).fill('definitely a silo')
  await expect(page.getByRole('textbox', { name: 'Admin group name' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Admin group name' }).fill('admins')
  await page.getByRole('checkbox', { name: 'Grant fleet admin' }).click()
  await expect(page.getByRole('textbox', { name: 'Admin group name' })).toHaveValue(
    'admins'
  )
  await expect(page.getByRole('checkbox', { name: 'Grant fleet admin' })).toBeChecked()
  await page.getByRole('radio', { name: 'Local only' }).click()
  await expect(page.getByRole('textbox', { name: 'Admin group name' })).toBeHidden()
  await page.getByRole('radio', { name: 'SAML + JIT' }).click()
  await expect(page.getByRole('textbox', { name: 'Admin group name' })).toHaveValue('')
  await expect(page.getByRole('checkbox', { name: 'Grant fleet admin' })).toBeChecked()
  await page.getByRole('textbox', { name: 'Admin group name' }).fill('admins')

  ////////////////////////////
  // QUOTAS
  ////////////////////////////

  const cpuQuota = page.getByRole('textbox', { name: 'CPU quota' })
  const decreaseCpuQuota = page.getByRole('button', { name: 'Decrease CPU quota' })

  // can't go below zero
  await expect(cpuQuota).toHaveValue('0')
  await expect(decreaseCpuQuota).toBeDisabled()

  await page.getByRole('textbox', { name: 'CPU quota' }).fill('30')
  await expect(decreaseCpuQuota).toBeEnabled() // now you can decrease it

  await page.getByRole('textbox', { name: 'Memory quota' }).fill('58')
  await page.getByRole('textbox', { name: 'Storage quota' }).fill('735')

  await page.getByRole('button', { name: 'Create silo' }).click()

  // expect error because no TLS cert
  await expect(modal.getByText('At least one certificate is required')).toBeVisible()

  ////////////////////////////
  // TLS CERT
  ////////////////////////////

  const openCertModalButton = page.getByRole('button', { name: 'Add TLS certificate' })
  await openCertModalButton.click()

  const certDialog = page.getByRole('dialog', { name: 'Add TLS certificate' })

  const certRequired = certDialog.getByText('Cert is required')
  const keyRequired = certDialog.getByText('Key is required')
  const nameRequired = certDialog.getByText('Name is required')
  await expectNotVisible(page, [certRequired, keyRequired, nameRequired])

  const certSubmit = page.getByRole('button', { name: 'Add Certificate' })
  await certSubmit.click()

  // Validation error for missing name + key and cert files
  await expectVisible(page, [certRequired, keyRequired, nameRequired])

  await chooseFile(page.getByLabel('Cert', { exact: true }), 'small')
  // garbage content should surface the soft "couldn't parse" notice
  await expect(certDialog.getByText("Couldn't parse certificate")).toBeVisible()
  await chooseFile(page.getByLabel('Key'), 'small')
  const certName = certDialog.getByRole('textbox', { name: 'Name' })

  // check name format validation
  await certName.fill('Bad Name')
  await certSubmit.click()
  await expect(
    certDialog.getByText('Can only contain lower-case letters, numbers, and dashes')
  ).toBeVisible()

  await certName.fill('test-cert')
  await certSubmit.click()

  // Check cert appears in the mini-table
  const certCell = page.getByRole('cell', { name: 'test-cert', exact: true })
  await expect(certCell).toBeVisible()

  // check unique name validation
  await openCertModalButton.click()
  await certName.fill('test-cert')
  await certSubmit.click()
  await expect(
    certDialog.getByText('A certificate with this name already exists')
  ).toBeVisible()

  // Change the name so it's unique
  await certName.fill('test-cert-2')

  // First upload a valid, non-expired cert that covers other-silo.sys.* —
  // no soft-validation notice should be visible
  const certInput = page.getByLabel('Cert', { exact: true })
  await certInput.setInputFiles({
    name: 'cert.pem',
    mimeType: 'application/x-pem-file',
    buffer: Buffer.from(validCertPem),
  })
  await expect(certDialog.getByText("Couldn't parse certificate")).toBeHidden()
  await expect(certDialog.getByText('Certificate expired')).toBeHidden()
  await expect(certDialog.getByText('Certificate domain mismatch')).toBeHidden()

  // Now swap to a real (expired) PEM whose SANs don't match
  // other-silo.sys.* — exercises the mismatch + expiry notices end to end
  await certInput.setInputFiles({
    name: 'cert.pem',
    mimeType: 'application/x-pem-file',
    buffer: Buffer.from(expiredCertPem),
  })
  await expect(certDialog.getByText('Certificate expired')).toBeVisible()
  await expect(certDialog.getByText('Certificate domain mismatch')).toBeVisible()
  await expect(certDialog.getByText('other-silo.sys.placeholder')).toBeVisible()
  await expect(certDialog.getByText("Couldn't parse certificate")).toBeHidden()
  await chooseFile(page.getByLabel('Key'), 'small')
  await certSubmit.click()
  await expect(page.getByRole('cell', { name: 'test-cert-2', exact: true })).toBeVisible()

  // now delete the first
  await page.getByRole('button', { name: 'remove cert test-cert', exact: true }).click()
  // Cert should not appear after it has been deleted
  await expect(certCell).toBeHidden()

  await page.click('role=button[name="Create silo"]')

  // it's there in the table
  await expectRowVisible(table, {
    name: 'other-silo',
    description: 'definitely a silo',
    'Identity mode': 'saml jit',
  })
  const otherSiloCell = page.getByRole('cell', { name: 'other-silo' })
  await expect(otherSiloCell).toBeVisible()

  // click into detail view and check the fleet role map
  await otherSiloCell.getByRole('link').click()
  await page.getByRole('tab', { name: 'Fleet roles' }).click()
  await expectVisible(page, [
    page.getByRole('heading', { name: 'other-silo' }),
    page.getByText('Silo adminFleet admin'),
  ])
  await expect(page.getByText('Silo viewerFleet viewer')).toBeHidden()

  // now go check the quotas in its Quotas tab
  await page.getByRole('tab', { name: 'Quotas' }).click()
  await expect(page.getByRole('region', { name: 'CPU' })).toContainText('30 vCPUs')
  await expect(page.getByRole('region', { name: 'Memory' })).toContainText('58 GiB')
  await expect(page.getByRole('region', { name: 'Storage' })).toContainText('735 GiB')

  // the cert added in the create form shows up in the Certificates tab
  await page.getByRole('tab', { name: 'Certificates' }).click()
  await expectRowVisible(page.getByRole('table'), { name: 'test-cert-2' })
  await expect(page.getByRole('cell', { name: 'test-cert', exact: true })).toBeHidden()

  // Go back to the silos list page to delete the silo using breadcrumbs
  await page
    .getByRole('navigation', { name: 'Breadcrumbs' })
    .getByRole('link', { name: 'Silos' })
    .click()

  // now delete it
  await clickRowAction(page, 'other-silo', 'Delete')
  await page.getByRole('button', { name: 'Confirm' }).click()

  await expect(otherSiloCell).toBeHidden()
})

test('Silo with no fleet role mappings', async ({ page }) => {
  await page.goto('/system/silos')
  await page.getByRole('link', { name: 'thrax' }).click()

  await expect(page.getByRole('heading', { name: 'thrax' })).toBeVisible()
  await page.getByRole('tab', { name: 'Fleet roles' }).click()

  await expect(page.getByText('This silo has no role mappings configured.')).toBeVisible()
})

test('Identity providers', async ({ page }) => {
  await page.goto('/system/silos/maze-war')

  await expectVisible(page, ['role=heading[name*=maze-war]'])

  await page.getByRole('link', { name: 'mock-idp' }).click()

  const dialog = page.getByRole('dialog', { name: 'Identity provider' })

  await expect(dialog).toBeVisible()
  await expect(page.getByRole('heading', { name: 'mock-idp' })).toBeVisible()
  // random stuff that's not in the table
  await expect(page.getByText('Entity ID')).toBeVisible()
  await expect(page.getByText('Single Logout (SLO) URL')).toBeVisible()

  await expect(page.getByRole('textbox', { name: 'Group attribute name' })).toHaveValue(
    'groups'
  )

  await page.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()

  await expect(dialog).toBeHidden()

  // test creating identity provider
  await page.getByRole('link', { name: 'New provider' }).click()

  await expect(dialog).toBeVisible()

  // test login URL preview in name field description
  await expect(page.getByText('login page: /login/maze-war/saml/idp-name')).toBeVisible()

  const nameField = dialog.getByLabel('Name', { exact: true })
  await nameField.fill('test-provider')

  // preview updates as you type
  await expect(
    page.getByText('login page: /login/maze-war/saml/test-provider')
  ).toBeVisible()

  // ACS URL should be populated with generated value
  const acsUrlField = dialog.getByLabel('ACS URL', { exact: true })
  const acsUrl = 'https://maze-war.sys.placeholder/login/maze-war/saml/test-provider'
  await expect(acsUrlField).toHaveValue(acsUrl)

  const acsUrlCheckbox = dialog.getByRole('checkbox', { name: 'Use standard ACS URL' })
  await expect(acsUrlCheckbox).toBeChecked()

  // uncheck the box and change the value
  await acsUrlCheckbox.click()
  await acsUrlField.fill('https://example.com')
  await expect(acsUrlField).toHaveValue('https://example.com')

  // re-check the box and verify that the value is regenerated
  await acsUrlCheckbox.click()
  await expect(acsUrlField).toHaveValue(acsUrl)

  // fill the rest of the form so we can check the values round-trip
  await dialog.getByLabel('Description').fill('test provider description')
  await dialog.getByLabel('Technical contact email').fill('admin@test-provider.example.com')
  await dialog.getByLabel('Service provider client ID').fill('test-sp-client-id')
  await dialog
    .getByLabel('Single Logout (SLO) URL')
    .fill('https://test-provider.example.com/slo')
  await dialog.getByLabel('Entity ID').fill('https://test-provider.example.com/entity')
  await dialog.getByLabel('Group attribute name').fill('test-groups')
  await dialog
    .getByLabel('Metadata source URL')
    .fill('https://test-provider.example.com/metadata')

  await page.getByRole('button', { name: 'Create provider' }).click()

  await closeToast(page)
  await expect(dialog).toBeHidden()

  // new provider should appear in table
  await expectRowVisible(page.getByRole('table'), {
    name: 'test-provider',
    Type: 'saml',
    description: 'test provider description',
  })

  await page.getByRole('link', { name: 'test-provider' }).click()
  await expect(nameField).toHaveValue('test-provider')
  await expect(nameField).toBeDisabled()
  await expect(acsUrlField).toHaveValue(acsUrl)
  await expect(acsUrlField).toBeDisabled()
  await expect(dialog.getByLabel('Description')).toHaveValue('test provider description')
  await expect(dialog.getByLabel('Technical contact email')).toHaveValue(
    'admin@test-provider.example.com'
  )
  await expect(dialog.getByLabel('Service provider client ID')).toHaveValue(
    'test-sp-client-id'
  )
  await expect(dialog.getByLabel('Single Logout (SLO) URL')).toHaveValue(
    'https://test-provider.example.com/slo'
  )
  await expect(dialog.getByLabel('Entity ID')).toHaveValue(
    'https://test-provider.example.com/entity'
  )
  await expect(dialog.getByLabel('Group attribute name')).toHaveValue('test-groups')
})

test('Silo IP pools', async ({ page }) => {
  await page.goto('/system/silos/maze-war/ip-pools')

  const table = page.getByRole('table')
  // Both unicast pools start as default (one IPv4, one IPv6) - valid dual-default scenario
  await expectRowVisible(table, { name: 'ip-pool-1default', Version: 'v4' })
  await expectRowVisible(table, { name: 'ip-pool-2default', Version: 'v6' })
  // Multicast pools are also linked as defaults
  await expectRowVisible(table, {
    name: 'ip-pool-5-multicast-v4default',
    Version: 'v4',
  })
  await expectRowVisible(table, {
    name: 'ip-pool-6-multicast-v6default',
    Version: 'v6',
  })
  await expect(table.getByRole('row')).toHaveCount(6) // header + 4 + sentinel `attach-fail`

  // clicking on pool goes to pool detail
  await page.getByRole('link', { name: 'ip-pool-1' }).click()
  await expect(page).toHaveURL(/\/system\/networking\/ip-pools\/[a-f0-9-]+/)
  await page.goBack()

  // unlink IPv4 pool
  await clickRowAction(page, 'ip-pool-1', 'Unlink')
  await expect(
    page
      .getByRole('dialog', { name: 'Unlink pool' })
      .getByText('Are you sure you want to unlink ip-pool-1?')
  ).toBeVisible()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByRole('cell', { name: 'ip-pool-1' })).toBeHidden()
  // ip-pool-2 should still be default
  await expectRowVisible(table, { name: 'ip-pool-2default', Version: 'v6' })

  // clear default for IPv6 pool
  await clickRowAction(page, 'ip-pool-2', 'Clear default')
  await expect(
    page
      .getByRole('dialog', { name: 'Clear default' })
      .getByText('Are you sure you want ip-pool-2 to stop being the default')
  ).toBeVisible()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expectRowVisible(table, { name: 'ip-pool-2', Version: 'v6' })
})

test('Silo IP pools link pool', async ({ page }) => {
  await page.goto('/system/silos/maze-war/ip-pools')

  const table = page.getByRole('table')
  // Both unicast pools start as default (one IPv4, one IPv6)
  await expectRowVisible(table, { name: 'ip-pool-1default', Version: 'v4' })
  await expectRowVisible(table, { name: 'ip-pool-2default', Version: 'v6' })
  // Multicast pools are also linked
  await expectRowVisible(table, {
    name: 'ip-pool-5-multicast-v4default',
    Version: 'v4',
  })
  await expectRowVisible(table, {
    name: 'ip-pool-6-multicast-v6default',
    Version: 'v6',
  })
  await expect(table.getByRole('row')).toHaveCount(6) // header + 4 + sentinel `attach-fail`

  const modal = page.getByRole('dialog', { name: 'Link pool' })
  await expect(modal).toBeHidden()

  // open link modal
  await page.getByRole('button', { name: 'Link pool' }).click()
  await expect(modal).toBeVisible()

  // close modal works
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(modal).toBeHidden()

  // reopen
  await page.getByRole('button', { name: 'Link pool' }).click()
  await expect(modal).toBeVisible()

  // verify that combobox's "no items match" appears when addNewItems prop is false or missing
  await page.getByPlaceholder('Select a pool').fill('x')
  await expect(page.getByText('No items match')).toBeVisible()

  // system service pools cannot be linked to silos
  await page.getByPlaceholder('Select a pool').fill('service-pool-v4')
  await expect(page.getByText('No items match')).toBeVisible()

  // before a pool is selected, the default checkbox label is generic
  await expect(
    page.getByRole('checkbox', { name: 'Make default pool for silo' })
  ).toBeVisible()

  // select pool in combobox
  await page.getByPlaceholder('Select a pool').fill('ip-pool')
  await page.getByRole('option', { name: 'ip-pool-3' }).click()

  // checkbox label now reflects the selected pool's version and type
  const defaultCheckbox = page.getByRole('checkbox', {
    name: 'Make default IPv4 unicast pool for silo',
  })

  // maze-war already has a v4 unicast default (ip-pool-1), so the label names the
  // pool that making ip-pool-3 default would demote (and reassures it stays linked)
  await expect(page.getByText('Replaces ip-pool-1, which stays linked')).toBeVisible()

  // checking the box and linking does it in one go: the console links ip-pool-3,
  // then promotes it, which demotes ip-pool-1 to non-default
  await defaultCheckbox.check()
  await modal.getByRole('button', { name: 'Link' }).click()

  // modal closes; ip-pool-3 is now the v4 unicast default and ip-pool-1 is demoted
  // but still linked
  await expect(modal).toBeHidden()
  await expectRowVisible(table, { name: 'ip-pool-3default', Version: 'v4' })
  await expectRowVisible(table, { name: 'ip-pool-1', Version: 'v4' })
})

test('Silo subnet pools link pool', async ({ page }) => {
  await page.goto('/system/silos/maze-war/subnet-pools')

  const table = page.getByRole('table')
  await expectRowVisible(table, { name: 'default-v4-subnet-pooldefault', Version: 'v4' })

  const modal = page.getByRole('dialog', { name: 'Link pool' })
  await expect(modal).toBeHidden()

  await page.getByRole('button', { name: 'Link pool' }).click()
  await expect(modal).toBeVisible()

  // before a pool is selected, the default checkbox label is generic
  await expect(
    page.getByRole('checkbox', { name: 'Make default subnet pool for silo' })
  ).toBeVisible()

  // select pool in combobox
  await page.getByPlaceholder('Select a pool').fill('myriad')
  await page.getByRole('option', { name: 'myriad-v4-subnet-pool' }).click()

  // checkbox label now reflects the selected pool's version
  const defaultCheckbox = page.getByRole('checkbox', {
    name: 'Make default IPv4 subnet pool for silo',
  })

  // maze-war already has a v4 default subnet pool (default-v4-subnet-pool), so the
  // label names the pool that making myriad default would demote
  await expect(
    page.getByText('Replaces default-v4-subnet-pool, which stays linked')
  ).toBeVisible()

  // checking the box and linking does it in one go: link myriad, then promote,
  // which demotes default-v4-subnet-pool
  await defaultCheckbox.check()
  await modal.getByRole('button', { name: 'Link' }).click()

  // modal closes; myriad is now the v4 default and the old default is demoted but
  // still linked
  await expect(modal).toBeHidden()
  await expectRowVisible(table, { name: 'myriad-v4-subnet-pooldefault', Version: 'v4' })
  await expectRowVisible(table, { name: 'default-v4-subnet-pool', Version: 'v4' })
})

// just a convenient form to test this with because it's tall
test('form scrolls to name field on already exists error', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 400 })
  await page.goto('/system/silos-new')

  const nameField = page.getByRole('textbox', { name: 'Name', exact: true })
  await expect(nameField).toBeInViewport()

  await nameField.fill('maze-war')

  // scroll all the way down so the name field is not visible
  await page
    .getByTestId('sidemodal-scroll-container')
    .evaluate((el: HTMLElement, to) => el.scrollTo(0, to), 800)
  await expect(nameField).not.toBeInViewport()

  await addTlsCert(page)

  await page.getByRole('button', { name: 'Create silo' }).click()

  await expect(nameField).toBeInViewport()
  await expect(page.getByText('name already exists').nth(0)).toBeVisible()
})

test('Quotas tab', async ({ page }) => {
  await page.goto('/system/silos/maze-war')
  await page.getByRole('tab', { name: 'Quotas' }).click()

  const cpu = page.getByRole('region', { name: 'CPU' })
  const memory = page.getByRole('region', { name: 'Memory' })
  const storage = page.getByRole('region', { name: 'Storage' })
  await expect(cpu).toContainText('50 vCPUs')
  await expect(cpu).toContainText('60%')
  await expect(cpu).toContainText('Provisioned30Available20')
  await expect(memory).toContainText('300 GiB')
  await expect(memory).toContainText('78%')
  await expect(memory).toContainText('Provisioned234 GiBAvailable66 GiB')
  await expect(storage).toContainText('7,168 GiB')
  await expect(storage).toContainText('61.43%')
  await expect(storage).toContainText('Provisioned4,403.2 GiBAvailable2,764.8 GiB')

  const sideModal = page.getByRole('dialog', { name: 'Edit quotas' })
  const edit = page.getByRole('button', { name: 'Edit quotas' })
  const submit = sideModal.getByRole('button', { name: 'Update quotas' })

  await edit.click()
  await expect(sideModal).toBeVisible()

  // test validation on empty field
  const memoryInput = sideModal.getByRole('textbox', { name: 'Memory' })
  await memoryInput.clear()
  await submit.click()
  await expect(sideModal.getByText('Memory quota is required')).toBeVisible()

  // try to type in a negative number HAHA YOU CAN'T
  await memoryInput.fill('-5')
  await expect(memoryInput).toHaveValue('')

  // only change one
  await memoryInput.fill('50')
  await submit.click()

  await expect(sideModal).toBeHidden()

  // only one changes, the others stay the same
  await expect(cpu).toContainText('50 vCPUs')
  // quota now below provisioned
  await expect(memory).toContainText('468%')
  await expect(memory).toContainText('Over quota184 GiB')
  await expect(storage).toContainText('7,168 GiB')
})

test('Silo certificates tab', async ({ page }) => {
  await page.goto('/system/silos/maze-war/certificates')
  const table = page.getByRole('table')
  await expectRowVisible(table, {
    name: 'maze-war-cert',
    Domains: 'maze-war.sys.oxide-dev.test+1',
  })
  await expectRowVisible(table, {
    name: 'maze-war-cert-multi',
    Domains: 'maze-war.sys.oxide-dev.test+4',
  })
  await expectRowVisible(table, {
    name: 'maze-war-cert-old',
    Expires: expect.stringContaining('Expired'),
  })

  // add
  await page.getByRole('link', { name: 'Add certificate' }).click()
  await expect(page).toHaveURL('/system/silos/maze-war/certificates-new')
  const dialog = page.getByRole('dialog', { name: 'Add TLS certificate' })
  await expect(dialog.getByRole('link', { name: 'TLS Certificates' })).toBeVisible()
  const nameField = dialog.getByRole('textbox', { name: 'Name' })
  await nameField.fill('maze-war-cert')
  // garbage content gets a soft notice but can still be submitted
  await chooseFile(dialog.getByLabel('Cert', { exact: true }), 'small')
  await expect(dialog.getByText("Couldn't parse certificate")).toBeVisible()
  await chooseFile(dialog.getByLabel('Key'), 'small')
  const submit = dialog.getByRole('button', { name: 'Add certificate' })
  await submit.click()
  // the API rejects the duplicate name
  await expect(dialog.getByText('Certificate name already exists')).toBeVisible()
  await nameField.fill('new-cert')
  await submit.click()
  await expect(dialog).toBeHidden()
  await expectToast(page, 'Certificate new-cert added')
  await expectRowVisible(table, { name: 'new-cert', Expires: 'Unknown' })

  // the detail modal can't show parsed fields either
  await page.getByRole('link', { name: 'new-cert' }).click()
  const modal = page.getByRole('dialog', { name: 'Certificate details' })
  await expect(modal.getByText("Couldn't parse certificate")).toBeVisible()
  await modal.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await expect(modal).toBeHidden()

  // no last-cert warning while other certs remain
  const confirm = page.getByRole('dialog', { name: 'Delete certificate' })
  const lastCertWarning = confirm.getByText('This is the only certificate')
  for (const name of ['maze-war-cert-old', 'maze-war-cert-multi', 'new-cert']) {
    await clickRowAction(page, name, 'Delete')
    await expect(lastCertWarning).toBeHidden()
    await confirm.getByRole('button', { name: 'Confirm' }).click()
    // the open modal hides the table from role queries, so wait for it to close
    // before checking that the row is gone
    await expect(confirm).toBeHidden()
    await expect(page.getByRole('cell', { name, exact: true })).toBeHidden()
    await expectToast(page, `Certificate ${name} deleted`)
  }

  // warning on the last one
  await clickRowAction(page, 'maze-war-cert', 'Delete')
  await expect(lastCertWarning).toBeVisible()
  await confirm.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByText('No certificates')).toBeVisible()
})

test('Fleet viewer can list and view silo certificates', async ({ browser }) => {
  const page = await getPageAsUser(browser, 'Jane Austen')
  await page.goto('/system/silos/maze-war/certificates')
  await page.getByRole('link', { name: 'maze-war-cert-old' }).click()
  await expect(page).toHaveURL('/system/silos/maze-war/certificates/maze-war-cert-old')

  const modal = page.getByRole('dialog', { name: 'Certificate details' })
  await expect(propertiesTableValue(modal, 'Issuer')).toHaveText(
    'CN=Oxide Dev Intermediate CA, O=Oxide Dev'
  )
  await expect(propertiesTableValue(modal, 'Expires')).toContainText('Expired')
  await expect(modal.getByText('ECDSA P-256')).toBeVisible()
  await expect(modal.getByText('Chain (3 certificates)')).toBeVisible()
  const chain = modal.getByRole('list', { name: 'Chain (3 certificates)' })
  await expect(chain.getByRole('listitem')).toHaveText([
    'Leaf: CN=maze-war.sys.oxide-dev.testIssued by CN=Oxide Dev Intermediate CA, O=Oxide Dev',
    'Intermediate 1: CN=Oxide Dev Intermediate CA, O=Oxide DevIssued by CN=Oxide Dev Root CA, O=Oxide Dev',
    'Root: CN=Oxide Dev Root CA, O=Oxide DevIssued by CN=Oxide Dev Root CA, O=Oxide Dev',
  ])

  await modal.getByRole('contentinfo').getByRole('button', { name: 'Close' }).click()
  await expect(modal).toBeHidden()
  await expect(page).toHaveURL('/system/silos/maze-war/certificates')

  // self-signed, with every domain listed on its own line
  await page.getByRole('link', { name: 'maze-war-cert-multi' }).click()
  await expect(propertiesTableValue(modal, 'Issuer')).toContainText('Self-signed')
  await expect(propertiesTableValue(modal, 'Expires')).not.toContainText('Expired')
  await expect(modal.getByText('Chain')).toBeHidden()
  await expect(
    modal.getByRole('list', { name: 'Domains' }).getByRole('listitem')
  ).toHaveText([
    'maze-war.sys.oxide-dev.test',
    '*.maze-war.sys.oxide-dev.test',
    'maze-war.sys.rack2.oxide-dev.test',
    'console.maze-war.example.com',
    'api.maze-war.example.com',
  ])

  // nonexistent cert shows 404
  await page.goto('/system/silos/maze-war/certificates/does-not-exist')
  await expect(page.getByText('Page not found')).toBeVisible()
})

test('Fleet viewer cannot delete or add silo certificates', async ({ browser }) => {
  // Jane Austen is a fleet viewer but not a silo admin on maze-war
  const page = await getPageAsUser(browser, 'Jane Austen')
  await page.goto('/system/silos/maze-war/certificates')

  await clickRowAction(page, 'maze-war-cert-old', 'Delete')
  const confirm = page.getByRole('dialog', { name: 'Delete certificate' })
  await confirm.getByRole('button', { name: 'Confirm' }).click()
  await expectToast(page, 'Action not authorized')

  await page.getByRole('link', { name: 'Add certificate' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add TLS certificate' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('new-cert')
  await chooseFile(dialog.getByLabel('Cert', { exact: true }), 'small')
  await chooseFile(dialog.getByLabel('Key'), 'small')
  await dialog.getByRole('button', { name: 'Add certificate' }).click()
  await expect(dialog.getByText('Action not authorized')).toBeVisible()
})
