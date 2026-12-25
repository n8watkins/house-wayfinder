/**
 * The network a request came from, by its IP address as Cloudflare saw it.
 * CF-Connecting-IP is set by Cloudflare's edge and overwrites anything a
 * client sends; X-Forwarded-For, X-Real-IP and the like are client-controlled
 * and never read. Local runs without the header share one bucket.
 */
export function clientNetwork(request: Request): string {
  const ip = request.headers.get('cf-connecting-ip')?.trim().toLowerCase()
  if (!ip || ip.length > 45 || !/^[0-9a-f:.]+$/.test(ip)) return 'unknown'
  if (ip.includes('.')) return ip
  // A home or a phone has a whole range of IPv6 addresses to pick from: the first four groups are the network.
  const [start = '', end] = ip.split('::')
  const groups = (part = '') => part.split(':').filter(Boolean)
  const skipped = end === undefined ? 0 : Math.max(0, 8 - groups(start).length - groups(end).length)
  const all = [...groups(start), ...Array<string>(skipped).fill('0'), ...groups(end)]
  return all.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')
}
