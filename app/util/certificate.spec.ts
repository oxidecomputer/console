/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { describe, expect, it } from 'vitest'

import { matchesDomain, parseCertChain, parseCertificate } from './certificate'

// Self-signed RSA 2048 cert, CN=test.example.com with five SANs, expired 2025-11-27
const rsaCert = `-----BEGIN CERTIFICATE-----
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

// Self-signed ECDSA P-256 cert with CN=cn-only.example.com and no SAN extension
const cnOnlyCert = `-----BEGIN CERTIFICATE-----
MIIBbzCCARagAwIBAgIUWbQFC/KX1kvL+SmZq4FJxJZb3nEwCgYIKoZIzj0EAwIw
HjEcMBoGA1UEAwwTY24tb25seS5leGFtcGxlLmNvbTAeFw0yNjAxMDEwMDAwMDBa
Fw0zNjAxMDEwMDAwMDBaMB4xHDAaBgNVBAMME2NuLW9ubHkuZXhhbXBsZS5jb20w
WTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAATW0899xSlwrzhMPT4RjIP6XrS1gKpj
K68pRQ7gfMpd40PIzeRfTr9P/FEuYcxiLflHFgC03h8ZNX7mtocAAM9IozIwMDAd
BgNVHQ4EFgQUj12sWZEEOo8cR7CJZvHO10INqS8wDwYDVR0TAQH/BAUwAwEB/zAK
BggqhkjOPQQDAgNHADBEAiBeW9AOFk4inM9CkdOOIkC8R36cPC9WXb+nIgY/kBMY
NwIgGycIrYMGxK9fTIJBwRZONTXrfwhqAamoCSNWcnTTPl4=
-----END CERTIFICATE-----`

// Leaf, intermediate, and root, each signed by the next
const chain = `-----BEGIN CERTIFICATE-----
MIIB7DCCAZKgAwIBAgIUfb1+d8ELyyzzLGZ+yfIT6Hdr1/wwCgYIKoZIzj0EAwIw
ODEiMCAGA1UEAwwZT3hpZGUgRGV2IEludGVybWVkaWF0ZSBDQTESMBAGA1UECgwJ
T3hpZGUgRGV2MB4XDTI0MDMwMTAwMDAwMFoXDTI1MDMwMTAwMDAwMFowJjEkMCIG
A1UEAwwbbWF6ZS13YXIuc3lzLm94aWRlLWRldi50ZXN0MFkwEwYHKoZIzj0CAQYI
KoZIzj0DAQcDQgAEm4CF7K45KRQoxmXoolhOk41jQeQrxxEHRlYFkxuBsguXj8Zk
Cojj5oftI5pWKs2aW3ZrO2I19wVKALV89tmTYqOBizCBiDAmBgNVHREEHzAdghtt
YXplLXdhci5zeXMub3hpZGUtZGV2LnRlc3QwCQYDVR0TBAIwADATBgNVHSUEDDAK
BggrBgEFBQcDATAdBgNVHQ4EFgQUtVq1Wg8q900VgamreI4RONb6DqUwHwYDVR0j
BBgwFoAUD7wXeh2FA1leK2UONTAv08oSH94wCgYIKoZIzj0EAwIDSAAwRQIhAOuG
OHiP06PSXtz7Q18piOlQlGN9KOb8RoU4GA7DEU5XAiA6B9zjr5UYmjV66ARdvEBf
68knJeA+6PtNslPQxLcAAQ==
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIB0DCCAXagAwIBAgIUTFjzO1oJr4S2rPJRSBQ8dV4WrscwCgYIKoZIzj0EAwIw
MDEaMBgGA1UEAwwRT3hpZGUgRGV2IFJvb3QgQ0ExEjAQBgNVBAoMCU94aWRlIERl
djAeFw0yNDAxMDEwMDAwMDBaFw0zNDAxMDEwMDAwMDBaMDgxIjAgBgNVBAMMGU94
aWRlIERldiBJbnRlcm1lZGlhdGUgQ0ExEjAQBgNVBAoMCU94aWRlIERldjBZMBMG
ByqGSM49AgEGCCqGSM49AwEHA0IABJvJh7jXzN2HajAgwFgYNIw2fv+hjGHhYfwD
vxoJzUgK7arJhW3ArKNoCCK1yeNOGIMlXErq6tyWVGKtCq3JgeKjZjBkMBIGA1Ud
EwEB/wQIMAYBAf8CAQAwDgYDVR0PAQH/BAQDAgEGMB0GA1UdDgQWBBQPvBd6HYUD
WV4rZQ41MC/TyhIf3jAfBgNVHSMEGDAWgBRivWhR+p25s/p/4N6WX17A4dCNaTAK
BggqhkjOPQQDAgNIADBFAiBMjm8TiUudGtWQoD8MYcJQnyqiIes31410ldCNe5to
NwIhAMMbNMkfvZhL3tmdBhCpv0uKQBgriIKQTZdU6w10t803
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIBpDCCAUqgAwIBAgIUQX4yUQAGOdziCSe3++ayxBPVmiwwCgYIKoZIzj0EAwIw
MDEaMBgGA1UEAwwRT3hpZGUgRGV2IFJvb3QgQ0ExEjAQBgNVBAoMCU94aWRlIERl
djAeFw0yNDAxMDEwMDAwMDBaFw0zNDAxMDEwMDAwMDBaMDAxGjAYBgNVBAMMEU94
aWRlIERldiBSb290IENBMRIwEAYDVQQKDAlPeGlkZSBEZXYwWTATBgcqhkjOPQIB
BggqhkjOPQMBBwNCAASXdODWRrbMR+RSc2uPK7iz3/3/tlMHu7G+9ImCmHRkdRxY
+8Za/EVpk/BAOVJuvhMrvOr8wcrcHEgJZvkCpH3Oo0IwQDAdBgNVHQ4EFgQUYr1o
UfqdubP6f+Dell9ewOHQjWkwDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMC
AQYwCgYIKoZIzj0EAwIDSAAwRQIhAKKwrPQ4My2MU9Rr4vY8o1aXw6XKyLCs8xzT
qx4Vy1i2AiBw+gwQHWbyLaXdhAkOW/RCTbcEQW8bLTu2cWUBec949w==
-----END CERTIFICATE-----`

describe('matchesDomain', () => {
  it('matches wildcard subdomains', () => {
    expect(matchesDomain('*.example.com', 'sub.example.com')).toBe(true)
    expect(matchesDomain('*.example.com', 'example.com')).toBe(false)
    expect(matchesDomain('*', 'any.domain')).toBe(false)
  })

  it('matches exact matches', () => {
    expect(matchesDomain('example.com', 'example.com')).toBe(true)
    expect(matchesDomain('example.com', 'www.example.com')).toBe(false)
  })

  it('only matches one level of wildcard', () => {
    expect(matchesDomain('*.example.com', 'sub.sub.example.com')).toBe(false)
    expect(matchesDomain('*.example.com', 'sub.sub.sub.example.com')).toBe(false)
  })

  it('does not match wildcard suffixes across label boundaries', () => {
    expect(matchesDomain('*.ys.example.com', 'foo.sys.example.com')).toBe(false)
  })

  it('matches with case insensitivity', () => {
    expect(matchesDomain('EXAMPLE.COM', 'example.com')).toBe(true)
    expect(matchesDomain('example.com', 'EXAMPLE.COM')).toBe(true)
    // wildcard branch must also be case-insensitive (RFC 6125 §6.4)
    expect(matchesDomain('*.SYS.EXAMPLE.COM', 'foo.sys.example.com')).toBe(true)
    expect(matchesDomain('*.sys.example.com', 'FOO.SYS.EXAMPLE.COM')).toBe(true)
  })

  it('tolerates a trailing dot in either argument', () => {
    expect(matchesDomain('example.com.', 'example.com')).toBe(true)
    expect(matchesDomain('example.com', 'example.com.')).toBe(true)
    expect(matchesDomain('*.example.com.', 'foo.example.com')).toBe(true)
  })

  it('rejects pathological "*." patterns', () => {
    // empty suffix after the wildcard would otherwise match any 2-label domain
    expect(matchesDomain('*.', 'a.b')).toBe(false)
    expect(matchesDomain('*.', 'foo.bar')).toBe(false)
  })

  it('does not match wildcards in non-leading positions', () => {
    expect(matchesDomain('test.*', 'test.com')).toBe(false)
    expect(matchesDomain('test.*.com', 'test.foo.com')).toBe(false)
    expect(matchesDomain('a.*.b.com', 'a.x.b.com')).toBe(false)
  })

  it('handles silo-style expected domains', () => {
    expect(
      matchesDomain('foo.sys.r2.oxide-preview.com', 'foo.sys.r2.oxide-preview.com')
    ).toBe(true)
    expect(
      matchesDomain('*.sys.r2.oxide-preview.com', 'foo.sys.r2.oxide-preview.com')
    ).toBe(true)
    expect(
      matchesDomain('*.sys.r2.oxide-preview.com', 'bar.sys.r2.oxide-preview.com')
    ).toBe(true)
    // wildcard must not match a sibling segment
    expect(
      matchesDomain('*.sys.r2.oxide-preview.com', 'foo.bar.r2.oxide-preview.com')
    ).toBe(false)
  })
})

describe('parseCertificate', () => {
  it('parses a cert', () => {
    const result = parseCertificate(rsaCert)
    expect(result).toMatchObject({
      subject: 'CN=test.example.com',
      domains: [
        'test.example.com',
        '*.test.example.com',
        '*.dev.example.com',
        'localhost',
        '127.0.0.1',
      ],
      keyAlgorithm: 'RSA 2048-bit',
      selfSigned: true,
    })
    expect(result?.notAfter.toISOString()).toBe('2025-11-27T14:18:18.000Z')
  })

  it('falls back to CN when there are no SANs', () => {
    expect(parseCertificate(cnOnlyCert)?.domains).toEqual(['cn-only.example.com'])
  })

  it('parses the leaf when given a chain', () => {
    expect(parseCertificate(chain)?.domains).toEqual(['maze-war.sys.oxide-dev.test'])
  })

  it('tolerates leading whitespace and BOM', () => {
    expect(parseCertificate(`\u{FEFF}  \n\t${rsaCert}\n\n`)?.subject).toBe(
      'CN=test.example.com'
    )
  })

  it('returns null for input that is not a PEM cert', () => {
    expect(parseCertificate('not-a-certificate')).toBeNull()
    expect(parseCertificate('')).toBeNull()
    // a non-PEM file (e.g. PNG) read as text
    expect(parseCertificate('\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR')).toBeNull()
  })
})

describe('parseCertChain', () => {
  it('parses every cert in a chain in order', async () => {
    const result = await parseCertChain(chain)
    expect(result).toEqual([
      {
        subject: 'CN=maze-war.sys.oxide-dev.test',
        issuer: 'CN=Oxide Dev Intermediate CA, O=Oxide Dev',
        domains: ['maze-war.sys.oxide-dev.test'],
        notBefore: new Date('2024-03-01T00:00:00Z'),
        notAfter: new Date('2025-03-01T00:00:00Z'),
        serialNumber: '7dbd7e77c10bcb2cf32c667ec9f213e8776bd7fc',
        keyAlgorithm: 'ECDSA P-256',
        selfSigned: false,
        sha256Fingerprint:
          'A3:23:14:06:E9:5F:03:D2:49:22:52:C4:1C:C2:9C:4B:38:6D:A9:D6:B1:3C:C2:E8:B7:BF:47:A1:63:05:4A:BF',
      },
      expect.objectContaining({
        subject: 'CN=Oxide Dev Intermediate CA, O=Oxide Dev',
        issuer: 'CN=Oxide Dev Root CA, O=Oxide Dev',
        selfSigned: false,
      }),
      expect.objectContaining({
        subject: 'CN=Oxide Dev Root CA, O=Oxide Dev',
        issuer: 'CN=Oxide Dev Root CA, O=Oxide Dev',
        selfSigned: true,
      }),
    ])
  })

  it('describes RSA keys by size', async () => {
    const [cert] = (await parseCertChain(rsaCert)) ?? []
    expect(cert.keyAlgorithm).toBe('RSA 2048-bit')
  })

  it('returns null when there are no PEM blocks', async () => {
    expect(await parseCertChain('not-a-certificate')).toBeNull()
  })

  it('returns null when any block fails to parse', async () => {
    const broken = '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----'
    expect(await parseCertChain(`${rsaCert}\n${broken}`)).toBeNull()
  })
})
