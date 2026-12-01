import { describe, expect, it } from 'vitest'
import { isPrivateHost } from './private-host'
import { isTrusted } from '../certificates'

describe('an address on your own network', () => {
  it('is a private or link-local address, localhost or a home network name', () => {
    for (const h of ['192.168.178.1', '10.0.0.5', '172.16.0.1', '172.31.255.255', '169.254.1.1', '127.0.0.1', 'localhost', 'fritz.box', 'nas.local', 'pi.lan', 'printer.home.arpa', 'box.fritz.box', '[fe80::1]', 'fd12:3456::1', '::1'])
      expect(isPrivateHost(h), h).toBe(true)
  })

  it('is not a public address or name', () => {
    for (const h of ['8.8.8.8', '172.32.0.1', '192.169.0.1', '300.168.0.1', 'github.com', 'local.example.com', 'fritz.box.evil.com', '2001:db8::1'])
      expect(isPrivateHost(h), h).toBe(false)
  })
})

describe('a certificate you trust', () => {
  const list = [{ host: '192.168.178.1', fingerprint: 'AA:BB', trustedAt: 0 }]

  it('is that one certificate of that host only', () => {
    expect(isTrusted(list, '192.168.178.1', 'AA:BB')).toBe(true)
    expect(isTrusted(list, '192.168.178.1', 'CC:DD')).toBe(false)
    expect(isTrusted(list, '192.168.178.2', 'AA:BB')).toBe(false)
  })

  it('never counts for a host outside your network, whatever the list says', () => {
    expect(isTrusted([{ host: 'github.com', fingerprint: 'AA:BB', trustedAt: 0 }], 'github.com', 'AA:BB')).toBe(false)
  })
})
