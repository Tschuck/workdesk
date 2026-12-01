import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { isPrivateHost } from './domain/private-host'

/** What is known of the certificate a web page's server showed. */
export interface CertificateInfo {
  hostname: string
  /** the browser's own checks (chain, date, name) passed */
  valid: boolean
  /** why not, e.g. net::ERR_CERT_DATE_INVALID */
  error?: string
  /** the browser refused it, but you trust this certificate for this host (see TrustedCertificates) */
  trusted?: boolean
  /** who the certificate was issued to: common name and organization */
  subject: string
  /** who issued it */
  issuer: string
  /** valid from / to, in ms since 1970 */
  validFrom: number
  validTo: number
  /** SHA-256 of the certificate, as hex pairs */
  fingerprint: string
}

/** The part of Electron's verify request that is used here. */
export interface VerifyRequest {
  hostname: string
  verificationResult: string
  certificate: {
    subjectName: string
    issuerName: string
    validStart: number
    validExpiry: number
    fingerprint: string
    subject?: { commonName?: string; organizations?: string[] }
    issuer?: { commonName?: string; organizations?: string[] }
  }
}

const who = (p: { commonName?: string; organizations?: string[] } | undefined, fallback: string): string => {
  const parts = [p?.commonName, p?.organizations?.[0]].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : fallback
}

/** `sha256/<base64>` as `AB:CD:…`. */
export function fingerprintHex(fingerprint: string): string {
  const b64 = fingerprint.replace(/^sha256\//i, '')
  try {
    return Buffer.from(b64, 'base64').toString('hex').toUpperCase().replace(/(..)(?=.)/g, '$1:')
  } catch {
    return fingerprint
  }
}

/** The certificates the pages' servers showed, by host: what the lock in the address bar tells. Only reads what the browser decided; it decides nothing. */
export class CertificateLog {
  private readonly byHost = new Map<string, CertificateInfo>()

  record(r: VerifyRequest, trusted = false): CertificateInfo {
    const c = r.certificate
    const info: CertificateInfo = {
      hostname: r.hostname,
      valid: r.verificationResult === 'net::OK',
      ...(r.verificationResult === 'net::OK' ? {} : { error: r.verificationResult, ...(trusted ? { trusted: true } : {}) }),
      subject: who(c.subject, c.subjectName),
      issuer: who(c.issuer, c.issuerName),
      validFrom: c.validStart * 1000,
      validTo: c.validExpiry * 1000,
      fingerprint: fingerprintHex(c.fingerprint)
    }
    this.byHost.set(r.hostname.toLowerCase(), info)
    return info
  }

  /** The certificate shown for the host of this address. */
  forUrl(url: string): CertificateInfo | undefined {
    try {
      return this.byHost.get(new URL(url).hostname.toLowerCase())
    } catch {
      return undefined
    }
  }
}

/** A certificate you chose to trust for a host of your network: that exact one (by its SHA-256), not another one the host shows later. */
export interface TrustedCertificate {
  host: string
  fingerprint: string
  /** ms since 1970 */
  trustedAt: number
}

/** Whether the certificate is one you trust for this host. A host that is not on your own network is never trusted this way. */
export const isTrusted = (list: readonly TrustedCertificate[], host: string, fingerprint: string): boolean =>
  isPrivateHost(host) && list.some((t) => t.host === host.toLowerCase() && t.fingerprint === fingerprint)

/** The certificates you trust, kept in a file. */
export class TrustedCertificates {
  private list: TrustedCertificate[] = []
  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as unknown
      this.list = Array.isArray(raw)
        ? raw.filter((t): t is TrustedCertificate => !!t && typeof t.host === 'string' && typeof t.fingerprint === 'string' && typeof t.trustedAt === 'number')
        : []
    } catch {
      this.list = []
    }
  }

  trusts(host: string, fingerprint: string): boolean {
    return isTrusted(this.list, host, fingerprint)
  }

  /** Trust the certificate the host showed last. Refused for a host that is not on your network, or when no certificate was seen. */
  async trust(info: CertificateInfo | undefined, now = Date.now()): Promise<void> {
    if (!info) throw new Error('No certificate was seen for this page yet: load it once first')
    if (!isPrivateHost(info.hostname)) throw new Error('Only a certificate of an address on your own network can be trusted')
    const host = info.hostname.toLowerCase()
    this.list = [...this.list.filter((t) => t.host !== host), { host, fingerprint: info.fingerprint, trustedAt: now }]
    await this.save()
  }

  async untrust(host: string): Promise<void> {
    this.list = this.list.filter((t) => t.host !== host.toLowerCase())
    await this.save()
  }

  private async save(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true })
    await writeFile(this.file, JSON.stringify(this.list, null, 2))
  }
}
