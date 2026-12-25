import { existsSync, globSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { createNonce, managerPolicy, staticSecurityHeaders } from '@/lib/security/headers'
import { cacheName, linkToken, sha256Hex, TOKEN_PATTERN } from '@/lib/security/token'
import { TEXT_LIMITS } from '@/lib/limits'
import { redact } from '@/lib/log'
import { isManager } from '@/lib/server/auth'
import { clientNetwork } from '@/lib/server/client-network'
import { sendSignInCode } from '@/lib/server/email'
import { isSameOrigin, readBytes } from '@/lib/server/http'
import { readLink, readPlace } from '@/lib/server/input'

const json = (body: unknown) => new Request('https://x.example', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const PLACE = { kind: 'water', label: 'Water shutoff', absent: false, where: '', notes: '', steps: [], pin: null, rev: 0 }

describe('API routes', () => {
  const routes = globSync('app/api/**/route.ts')

  it.each(routes)('%s goes through open() or authed()', (file) => {
    const source = readFileSync(file, 'utf8')
    const methods = [...source.matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b(.*)/g)]
    expect(methods.length).toBeGreaterThan(0)
    for (const [, , rest] of methods) expect(rest).toMatch(/^ = (?:open|authed)[<(]/)
  })

  it('needs a manager everywhere except to sign in and out', () => {
    const open = routes.filter((file) => /= open[<(]/.test(readFileSync(file, 'utf8')))
    expect(open.sort()).toEqual(['app/api/sign-in/code/route.ts', 'app/api/sign-in/route.ts', 'app/api/sign-out/route.ts'])
  })

  it('never changes anything when a share page is only read', () => {
    for (const file of globSync('app/s/**/route.ts')) {
      const reads = /export async function GET[\s\S]*?\n}/.exec(readFileSync(file, 'utf8'))?.[0] ?? ''
      expect(reads).not.toMatch(/noteOpened|INSERT|UPDATE|DELETE/)
    }
  })

  it('has no middleware, which OpenNext would run without our headers', () => {
    expect(['middleware.ts', 'proxy.ts'].filter((file) => existsSync(file))).toEqual([])
  })
})

describe('what the server accepts', () => {
  it('refuses a code in any box, and says which one', async () => {
    const boxes: [string, object][] = [
      ['label', { label: 'Gate 4821' }],
      ['where', { where: 'By the door, code 4821' }],
      ['notes', { notes: 'Turn it off.\nAlarm code: 4821' }],
      ['steps.1', { steps: [{ id: 'a', text: 'Go in', photoId: null, mark: null }, { id: 'b', text: 'Punch in 4821', photoId: null, mark: null }] }],
    ]
    for (const [field, change] of boxes) {
      await expect(readPlace(json({ ...PLACE, ...change }))).rejects.toMatchObject({ code: 'looks_like_code', details: { field } })
    }
    await expect(readPlace(json({ ...PLACE, kind: 'alarm', label: 'Keypad', notes: '4821 turns it off' }))).rejects.toMatchObject({ code: 'looks_like_code' })
    await expect(readLink(json({ id: crypto.randomUUID(), label: 'Sam, gate 4821', days: 7, includeAlarm: false }))).rejects.toMatchObject({ code: 'looks_like_code' })
  })

  it('cleans and measures text', async () => {
    expect(await readPlace(json({ ...PLACE, where: '  Behind\n the furnace ' }))).toMatchObject({ where: 'Behind the furnace' })
    await expect(readPlace(json({ ...PLACE, where: 'x'.repeat(TEXT_LIMITS.where + 1) }))).rejects.toMatchObject({ code: 'bad_request', details: { field: 'where' } })
    await expect(readPlace(json({ ...PLACE, label: ' ' }))).rejects.toMatchObject({ code: 'bad_request' })
  })

  it('allows "not in this home" for gas only: every home has water', async () => {
    await expect(readPlace(json({ ...PLACE, absent: true }))).rejects.toMatchObject({ code: 'bad_request' })
    expect(await readPlace(json({ ...PLACE, kind: 'gas', absent: true }))).toMatchObject({ absent: true })
  })

  it('ends a link that shows the alarm within 30 days, and every link some day', async () => {
    const link = { id: crypto.randomUUID(), label: '', days: 365, includeAlarm: false }
    expect(await readLink(json(link))).toEqual(link)
    await expect(readLink(json({ ...link, includeAlarm: true }))).rejects.toMatchObject({ code: 'bad_request' })
    await expect(readLink(json({ ...link, days: 9999 }))).rejects.toMatchObject({ code: 'bad_request' })
  })

  it('stops reading a body that is too large, whatever it said its size was', async () => {
    const request = new Request('https://x.example', { method: 'POST', body: new Uint8Array(2000) })
    await expect(readBytes(request, 1000)).rejects.toMatchObject({ code: 'too_large' })
  })

  it('takes writes from its own pages only', () => {
    const from = (headers: Record<string, string>) => isSameOrigin(new Request('https://maps.example/api', { headers }), 'https://maps.example')
    expect(from({ origin: 'https://maps.example' })).toBe(true)
    expect(from({ origin: 'https://evil.example' })).toBe(false)
    expect(from({ origin: 'https://maps.example', 'sec-fetch-site': 'cross-site' })).toBe(false)
    expect(from({})).toBe(false)
  })
})

describe('secrets and people', () => {
  it('makes a link from its id and the secret, and stores neither', async () => {
    const secret = 's'.repeat(32)
    const token = await linkToken(secret, 'link-1')
    expect(token).toMatch(TOKEN_PATTERN)
    expect(await linkToken(secret, 'link-1')).toBe(token)
    expect(await linkToken(secret, 'link-2')).not.toBe(token)
    expect(await linkToken('t'.repeat(32), 'link-1')).not.toBe(token)
    expect(await sha256Hex(token)).not.toContain(token)
    expect(await cacheName(token)).not.toContain(token.slice(0, 8))
    await expect(linkToken('short', 'link-1')).rejects.toThrow()
  })

  it('lets only listed addresses in', () => {
    const env = { MANAGER_EMAILS: 'Dana@example.com, sam@example.com' }
    expect(isManager(env, 'dana@example.com ')).toBe(true)
    for (const other of ['', 'ana@example.com', 'dana@example.com.evil.example', 'example.com']) expect(isManager(env, other)).toBe(false)
    expect(isManager({ MANAGER_EMAILS: '' }, '')).toBe(false)
  })

  it('never keeps sign-in codes in the database in production', async () => {
    const prepare = vi.fn()
    const env = { APP_ENV: 'production', EMAIL_TRANSPORT: 'outbox', DB: { prepare } } as unknown as CloudflareEnv
    await expect(sendSignInCode(env, 'dana@example.com', '123456')).rejects.toThrow()
    expect(prepare).not.toHaveBeenCalled()
  })

  it('believes only Cloudflare about who is calling', () => {
    const network = (headers: Record<string, string>) => clientNetwork(new Request('https://x.example', { headers }))
    expect(network({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.2.3.4' })).toBe('203.0.113.9')
    expect(network({ 'x-forwarded-for': '1.2.3.4' })).toBe('unknown')
  })

  it('counts all addresses of one home or phone as one', () => {
    const network = (ip: string) => clientNetwork(new Request('https://x.example', { headers: { 'cf-connecting-ip': ip } }))
    for (const ip of ['2001:db8:12:34::1', '2001:0DB8:0012:0034:a1b2:c3d4:e5f6:0718', '2001:db8:12:34:ffff::']) expect(network(ip)).toBe('2001:db8:12:34')
    expect(network('2001:db8::5')).toBe('2001:db8:0:0')
    expect(network('2001:db8:12:35::1')).not.toBe(network('2001:db8:12:34::1'))
  })

  it('logs routes and names of errors, never content', () => {
    expect(redact({ route: '/s/[token]', note: 'behind the furnace', code: 'x'.repeat(60) } as never)).toEqual({ route: '/s/[token]' })
  })

  it('locks down every page', () => {
    const policy = managerPolicy({ nonce: 'abc', https: true })
    expect(policy).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic';")
    expect(policy).not.toContain('unsafe-eval')
    expect(policy).toContain("frame-ancestors 'none'")
    expect(new Map(staticSecurityHeaders({ https: true })).get('Strict-Transport-Security')).toBeDefined()
    expect(createNonce()).not.toBe(createNonce())
  })
})
