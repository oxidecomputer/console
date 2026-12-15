/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import * as R from 'remeda'

import type {
  Certificate,
  IdentityProvider,
  SamlIdentityProvider,
  ScimClientBearerToken,
  Silo,
  SiloAuthSettings,
  SiloQuotas,
} from '@oxide/api'

import { GiB, TiB } from '~/util/units'

import type { Json } from './json-type'

export const silos: Json<Silo[]> = [
  {
    id: '6d3a9c06-475e-4f75-b272-c0d0e3f980fa',
    name: 'maze-war',
    description: 'a silo',
    time_created: new Date(2021, 3, 1).toISOString(),
    time_modified: new Date(2021, 4, 2).toISOString(),
    discoverable: true,
    identity_mode: 'saml_jit',
    mapped_fleet_roles: {
      collaborator: ['admin'],
    },
  },
  {
    id: '68b58556-15b9-4ccb-adff-9fd3c7de1f9a',
    name: 'myriad',
    description: 'a second silo',
    time_created: new Date(2023, 1, 28).toISOString(),
    time_modified: new Date(2023, 6, 12).toISOString(),
    discoverable: true,
    identity_mode: 'saml_jit',
    mapped_fleet_roles: {
      viewer: ['viewer'],
    },
  },
  // Test silos for IP pool configuration scenarios
  {
    id: '7a1b2c3d-4e5f-4a7b-8c9d-0e1f2a3b4c5d',
    name: 'thrax',
    description: 'silo with v6-only default pool',
    time_created: new Date(2024, 0, 1).toISOString(),
    time_modified: new Date(2024, 0, 2).toISOString(),
    discoverable: true,
    identity_mode: 'saml_jit',
    mapped_fleet_roles: {},
  },
  {
    id: '8b2c3d4e-5f6a-4b8c-9d0e-1f2a3b4c5d6e',
    name: 'pelerines',
    description: 'silo with no default pools',
    time_created: new Date(2024, 0, 3).toISOString(),
    time_modified: new Date(2024, 0, 4).toISOString(),
    discoverable: true,
    identity_mode: 'saml_jit',
    mapped_fleet_roles: {},
  },
  {
    id: '9c3d4e5f-6a7b-4c9d-8e1f-2a3b4c5d6e7f',
    name: 'no-pools',
    description: 'silo with no IP pools',
    time_created: new Date(2024, 0, 11).toISOString(),
    time_modified: new Date(2024, 0, 12).toISOString(),
    discoverable: true,
    identity_mode: 'saml_jit',
    mapped_fleet_roles: {},
  },
]

export const defaultSilo = silos[0]
export const myriadSilo = silos[1]
export const thraxSilo = silos[2]
export const pelerinesSilo = silos[3]
export const noPoolsSilo = silos[4]

export const siloQuotas: Json<SiloQuotas[]> = [
  {
    silo_id: silos[0].id,
    cpus: 50,
    memory: 300 * GiB,
    storage: 7 * TiB,
  },
  {
    silo_id: silos[1].id,
    cpus: 34,
    memory: 500 * GiB,
    storage: 9 * TiB,
  },
  {
    silo_id: silos[2].id,
    cpus: 20,
    memory: 100 * GiB,
    storage: 2 * TiB,
  },
  {
    silo_id: silos[3].id,
    cpus: 20,
    memory: 100 * GiB,
    storage: 2 * TiB,
  },
  {
    silo_id: silos[4].id,
    cpus: 20,
    memory: 100 * GiB,
    storage: 2 * TiB,
  },
]

// unlike siloQuotas, this doesn't exactly match how it's done in Nexus, but
// it's good enough. All we need is to be able to pull the provisioned amounts
// for a given silo. Note it has the same shape as the quotas object.
export const siloProvisioned: Json<SiloQuotas[]> = [
  {
    silo_id: silos[0].id,
    cpus: 30,
    memory: 234 * GiB,
    storage: 4.3 * TiB,
  },
  {
    silo_id: silos[1].id,
    cpus: 8,
    memory: 150 * GiB,
    storage: 2 * TiB,
  },
  {
    silo_id: silos[2].id,
    cpus: 2,
    memory: 16 * GiB,
    storage: 0.5 * TiB,
  },
  {
    silo_id: silos[3].id,
    cpus: 2,
    memory: 16 * GiB,
    storage: 0.5 * TiB,
  },
  {
    silo_id: silos[4].id,
    cpus: 0,
    memory: 0,
    storage: 0,
  },
]

export const samlIdp: Json<SamlIdentityProvider> = {
  id: '2a96ce6f-c178-4631-9cde-607d65b539c7',
  description: 'An identity provider but what if it had a really long description',
  name: 'mock-idp',
  time_created: new Date(2021, 4, 3, 4).toISOString(),
  time_modified: new Date(2021, 4, 3, 5).toISOString(),
  acs_url: '',
  idp_entity_id: '',
  public_cert: '',
  slo_url: '',
  sp_client_id: '',
  technical_contact_email: '',
  group_attribute_name: 'groups',
}

// This works differently from Nexus, but the result is the same. In Nexus,
// there are separate (redundant) tables for IdentityProvider and
// SamlIdentityProvider, plus a join table for (silo_id, idp_id). We can
// accomplish the same thing with a single table.

type DbIdp = {
  type: 'saml'
  siloId: string
  provider: Json<SamlIdentityProvider>
}

export const identityProviders: DbIdp[] = [
  { type: 'saml', siloId: defaultSilo.id, provider: samlIdp },
]

/**
 * Extract generic `IdentityProvider` from a specific `*IdentityProvider`
 * type like `SamlIdentityProvider`
 */
export const toIdp = ({ provider, type }: DbIdp): Json<IdentityProvider> => ({
  provider_type: type,
  ...R.pick(provider, ['id', 'name', 'description', 'time_created', 'time_modified']),
})

const loginAgreementText = `
You are accessing a system provided for authorized use only. By signing in, you consent to the following conditions:

1. Activity on this system may be monitored, recorded, and audited for security, compliance, and operational purposes.

2. You have no reasonable expectation of privacy regarding any communication or data transiting or stored on this system.

3. Unauthorized use of this system is prohibited and may result in disciplinary action as well as civil and criminal penalties.

4. Any data collected may be disclosed to authorized personnel and, where required, to law enforcement.

For access requests or questions about this policy, contact it-help@example.com.`

export const siloSettings: Json<SiloAuthSettings>[] = [
  {
    silo_id: defaultSilo.id,
    device_token_max_ttl_seconds: 3600 * 24, // 1 hour in seconds
    agreement_text: loginAgreementText,
  },
  {
    silo_id: silos[1].id,
    device_token_max_ttl_seconds: 7200, // 2 hours in seconds
  },
  {
    silo_id: silos[2].id,
    device_token_max_ttl_seconds: 3600,
  },
  {
    silo_id: silos[3].id,
    device_token_max_ttl_seconds: 3600,
  },
  {
    silo_id: silos[4].id,
    device_token_max_ttl_seconds: 3600,
  },
]

// SCIM tokens are stored with siloId for filtering, similar to identity providers
type DbScimToken = Json<ScimClientBearerToken> & { siloId: string }

export const scimTokens: DbScimToken[] = [
  {
    id: 'a1b2c3d4-e5f6-4890-abcd-ef1234567890',
    time_created: new Date(2025, 8, 15).toISOString(),
    time_expires: null,
    siloId: defaultSilo.id,
  },
  {
    id: 'b2c3d4e5-f6a7-4901-bcde-f12345678901',
    time_created: new Date(2025, 8, 20).toISOString(),
    time_expires: null,
    siloId: defaultSilo.id,
  },
]

// Self-signed, valid until 2036, SANs maze-war.sys.oxide-dev.test and wildcard
const mazeWarCertPem = `-----BEGIN CERTIFICATE-----
MIIByDCCAW2gAwIBAgIUKuBoCIKd3mtVnA3Cxk3gfP9hrSAwCgYIKoZIzj0EAwIw
JjEkMCIGA1UEAwwbbWF6ZS13YXIuc3lzLm94aWRlLWRldi50ZXN0MB4XDTI2MTAx
NTE2MjQzNFoXDTM2MTAxMjE2MjQzNFowJjEkMCIGA1UEAwwbbWF6ZS13YXIuc3lz
Lm94aWRlLWRldi50ZXN0MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAElkR9qjM7
EsZrI8vafuzmk/j7u/5lAaRekCnwHCOPMBUhPUmycy+3O8T75mu0SEFeFUxglRK1
JIFsYRaGKp5OkKN5MHcwHQYDVR0OBBYEFGKTDcfMv8KXyb5+lTf17rMuYPdsMA8G
A1UdEwEB/wQFMAMBAf8wRQYDVR0RBD4wPIIbbWF6ZS13YXIuc3lzLm94aWRlLWRl
di50ZXN0gh0qLm1hemUtd2FyLnN5cy5veGlkZS1kZXYudGVzdDAKBggqhkjOPQQD
AgNJADBGAiEAqeST0LMSYOw662qNZq6/Kx3JZtQ0W4nMRnrvjNCmvRwCIQDRoJVx
2OpJKp/Tjo+Y2TudNIefL7OPPGgtdlA6nYBraA==
-----END CERTIFICATE-----
`

// Leaf for maze-war, intermediate CA, and root CA, each signed by the next. The
// leaf was valid from 2024-03-01 to 2025-03-01, so it shows as expired.
const mazeWarChainPem = `-----BEGIN CERTIFICATE-----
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
-----END CERTIFICATE-----
`

// Self-signed, valid until 2036, with five SANs to exercise domain overflow
const mazeWarMultiPem = `-----BEGIN CERTIFICATE-----
MIICJzCCAc2gAwIBAgIUeWoagXeOk1cETnpwJROcT75HUtUwCgYIKoZIzj0EAwIw
JjEkMCIGA1UEAwwbbWF6ZS13YXIuc3lzLm94aWRlLWRldi50ZXN0MB4XDTI2MTIx
MDE5NDUwNVoXDTM2MTIwNzE5NDUwNVowJjEkMCIGA1UEAwwbbWF6ZS13YXIuc3lz
Lm94aWRlLWRldi50ZXN0MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEcnz/vZ1C
Sgd37sq3ixNo6d428VOpybnmPAL1DwJ/p+Oc+adBO1P2zfo5OIAZ0NESuO6hxGQs
dx9naP9XhylmYKOB2DCB1TAdBgNVHQ4EFgQUQ3+sKiZ/l4XFZMWo8nxtcSQQ/Skw
DwYDVR0TAQH/BAUwAwEB/zCBogYDVR0RBIGaMIGXghttYXplLXdhci5zeXMub3hp
ZGUtZGV2LnRlc3SCHSoubWF6ZS13YXIuc3lzLm94aWRlLWRldi50ZXN0giFtYXpl
LXdhci5zeXMucmFjazIub3hpZGUtZGV2LnRlc3SCHGNvbnNvbGUubWF6ZS13YXIu
ZXhhbXBsZS5jb22CGGFwaS5tYXplLXdhci5leGFtcGxlLmNvbTAKBggqhkjOPQQD
AgNIADBFAiAXmgkR+TsElQWn8CEwAThd3xMglfh8Mr9JF8gTItqVwgIhAKbG94Dl
HYve1+w7XkAL2z5DcB/J7hqAItzMZC1xMUPP
-----END CERTIFICATE-----
`

// Certificates are stored with siloId for filtering, like SCIM tokens
type DbCertificate = Json<Certificate> & { siloId: string }

export const certificates: DbCertificate[] = [
  {
    id: '7d36cbfc-9dba-4600-9816-323a22b4c719',
    name: 'maze-war-cert',
    description: 'Wildcard cert for the maze-war silo',
    cert: mazeWarCertPem,
    service: 'external_api',
    time_created: new Date(2025, 8, 15).toISOString(),
    time_modified: new Date(2025, 8, 15).toISOString(),
    siloId: defaultSilo.id,
  },
  {
    id: 'b80d698f-4c8c-4394-892b-476541667f3a',
    name: 'maze-war-cert-old',
    description: '',
    cert: mazeWarChainPem,
    service: 'external_api',
    time_created: new Date(2024, 2, 1).toISOString(),
    time_modified: new Date(2024, 2, 1).toISOString(),
    siloId: defaultSilo.id,
  },
  {
    id: 'a4f9b227-630e-46eb-818e-c28285912845',
    name: 'maze-war-cert-multi',
    description: 'Covers several hostnames',
    cert: mazeWarMultiPem,
    service: 'external_api',
    time_created: new Date(2025, 10, 3).toISOString(),
    time_modified: new Date(2025, 10, 3).toISOString(),
    siloId: defaultSilo.id,
  },
]
