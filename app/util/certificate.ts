/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, you can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright Oxide Computer Company
 */
import { SubjectAlternativeNameExtension, X509Certificate } from '@peculiar/x509'

// Also skips leading whitespace, a BOM, or anything else around the blocks
const PEM_BLOCKS_RE = /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g

/** What can be read from a cert synchronously, without WebCrypto */
export type CertInfo = {
  subject: string
  issuer: string
  /** DNS names from the SAN extension, falling back to CN when there are none */
  domains: string[]
  notBefore: Date
  notAfter: Date
  serialNumber: string
  keyAlgorithm: string
  selfSigned: boolean
}

export type ParsedCert = CertInfo & {
  /** colon-separated uppercase hex, the format browsers and openssl show */
  sha256Fingerprint: string
}

const toHex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0').toUpperCase())

function describeKey(alg: Algorithm & { namedCurve?: string; modulusLength?: number }) {
  if (alg.namedCurve) return `${alg.name} ${alg.namedCurve}`
  // WebCrypto names RSA keys after a signature scheme like RSASSA-PKCS1-v1_5,
  // which says nothing about the key itself
  if (alg.modulusLength) return `RSA ${alg.modulusLength}-bit`
  return alg.name
}

function certInfo(cert: X509Certificate): CertInfo {
  const sans = cert.getExtension(SubjectAlternativeNameExtension)?.names.items ?? []
  return {
    subject: cert.subject,
    issuer: cert.issuer,
    // RFC 6125 §6.4.4: CN is only a fallback when there are no SANs
    // https://www.rfc-editor.org/rfc/rfc6125.html#section-6.4.4
    domains: sans.length > 0 ? sans.map((n) => n.value) : cert.subjectName.getField('CN'),
    notBefore: cert.notBefore,
    notAfter: cert.notAfter,
    serialNumber: cert.serialNumber,
    keyAlgorithm: describeKey(cert.publicKey.algorithm),
    selfSigned: cert.subject === cert.issuer,
  }
}

/**
 * Parse the first cert in a PEM bundle. Users often paste a chain, and by
 * convention the leaf, the cert that has to match the silo's domain, comes
 * first. Returns null if there's no PEM block or it fails to parse.
 */
export function parseCertificate(pem: string): CertInfo | null {
  const first = pem.match(PEM_BLOCKS_RE)?.[0]
  if (!first) return null
  try {
    return certInfo(new X509Certificate(first))
  } catch {
    return null
  }
}

/**
 * Parse every cert in a PEM chain, leaf first by convention. Returns null if
 * there are no PEM blocks or any block fails to parse.
 */
export async function parseCertChain(pem: string): Promise<ParsedCert[] | null> {
  const blocks = pem.match(PEM_BLOCKS_RE)
  if (!blocks) return null
  try {
    return await Promise.all(
      blocks.map(async (block) => {
        const cert = new X509Certificate(block)
        const thumbprint = await cert.getThumbprint('SHA-256')
        return { ...certInfo(cert), sha256Fingerprint: toHex(thumbprint).join(':') }
      })
    )
  } catch {
    return null
  }
}

export function matchesDomain(pattern: string, domain: string): boolean {
  // RFC 6125 §6.4: DNS comparisons are case-insensitive. RFC 4592 allows
  // a trailing dot in FQDNs, so normalize both sides up front.
  const normPattern = pattern.replace(/\.$/, '').toLowerCase()
  const normDomain = domain.replace(/\.$/, '').toLowerCase()

  const patternParts = normPattern.split('.')
  const domainParts = normDomain.split('.')

  // RFC 6125 disallows a bare '*' wildcard
  if (normPattern === '*') return false

  if (patternParts[0] === '*') {
    // same number of labels (prevents *.domain.com matching a.b.domain.com)
    if (domainParts.length !== patternParts.length) return false
    // reject pathological '*.' (would match any 2-label domain)
    if (patternParts.length === 1 || patternParts[1] === '') return false
    return patternParts.slice(1).every((part, i) => part === domainParts[i + 1])
  }

  // parts must match exactly for non-wildcard patterns
  return (
    patternParts.length === domainParts.length &&
    patternParts.every((part, i) => part === domainParts[i])
  )
}
