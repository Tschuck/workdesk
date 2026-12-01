/**
 * An address on your own network (a router such as the Fritz!Box, a NAS): private and link-local IPv4 and IPv6, localhost, and the names
 * home networks use (`.local`, `.lan`, `.home.arpa`, `.internal`, `fritz.box`). Only these can be trusted with a certificate the browser refuses.
 */
export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])]
    if (v4.slice(1).some((p) => Number(p) > 255)) return false
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
  }
  if (h.includes(':')) return h === '::1' || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h)
  return h === 'localhost' || h === 'fritz.box' || /\.(localhost|local|lan|home\.arpa|internal|fritz\.box)$/.test(h)
}
