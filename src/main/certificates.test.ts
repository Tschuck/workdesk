import { describe, expect, it } from 'vitest'
import { CertificateLog, fingerprintHex } from './certificates'

const request = (over = {}) => ({
  hostname: 'Github.com',
  verificationResult: 'net::OK',
  certificate: {
    subjectName: 'CN=github.com',
    issuerName: 'CN=Sectigo',
    validStart: 1_700_000_000,
    validExpiry: 1_800_000_000,
    fingerprint: 'sha256/qrvM3u8=',
    subject: { commonName: 'github.com', organizations: ['GitHub, Inc.'] },
    issuer: { commonName: 'Sectigo ECC' }
  },
  ...over
})

describe('certificates of pages', () => {
  it('keeps who it was issued to and by, the dates and the fingerprint, by host', () => {
    const log = new CertificateLog()
    log.record(request())
    expect(log.forUrl('https://github.com/o/r')).toEqual({
      hostname: 'Github.com',
      valid: true,
      subject: 'github.com, GitHub, Inc.',
      issuer: 'Sectigo ECC',
      validFrom: 1_700_000_000_000,
      validTo: 1_800_000_000_000,
      fingerprint: 'AA:BB:CC:DE:EF'
    })
    expect(log.forUrl('https://other.test')).toBeUndefined()
    expect(log.forUrl('not a url')).toBeUndefined()
  })
  it('says why the browser did not trust it', () => {
    const log = new CertificateLog()
    const info = log.record(request({ verificationResult: 'net::ERR_CERT_DATE_INVALID' }))
    expect(info).toMatchObject({ valid: false, error: 'net::ERR_CERT_DATE_INVALID' })
  })
  it('falls back to the plain names', () => {
    const log = new CertificateLog()
    const r = request()
    const info = log.record({ ...r, certificate: { ...r.certificate, subject: undefined, issuer: undefined } })
    expect(info).toMatchObject({ subject: 'CN=github.com', issuer: 'CN=Sectigo' })
  })
  it('writes a fingerprint as hex pairs', () => {
    expect(fingerprintHex('sha256/AAE=')).toBe('00:01')
  })
})

describe('trusting a certificate', () => {
  it('is kept in its file, refused for a public host, and can be taken back', async () => {
    const { mkdtemp, rm } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { TrustedCertificates } = await import('./certificates')
    const dir = await mkdtemp(join(tmpdir(), 'wd-certs-'))
    try {
      const file = join(dir, 'trusted.json')
      const log = new CertificateLog()
      const box = log.record(request({ hostname: '192.168.178.1', verificationResult: 'net::ERR_CERT_AUTHORITY_INVALID' }))
      const store = new TrustedCertificates(file)
      await store.load()
      await store.trust(box, 5)
      const again = new TrustedCertificates(file)
      await again.load()
      expect(again.trusts('192.168.178.1', box.fingerprint)).toBe(true)
      expect(again.trusts('192.168.178.1', '00:11')).toBe(false)
      await expect(again.trust(log.record(request()))).rejects.toThrow(/own network/)
      await expect(again.trust(undefined)).rejects.toThrow(/No certificate/)
      await again.untrust('192.168.178.1')
      expect(again.trusts('192.168.178.1', box.fingerprint)).toBe(false)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('marks a refused certificate you trust', () => {
    const log = new CertificateLog()
    expect(log.record(request({ hostname: 'fritz.box', verificationResult: 'net::ERR_CERT_AUTHORITY_INVALID' }), true)).toMatchObject({ valid: false, trusted: true })
  })
})
