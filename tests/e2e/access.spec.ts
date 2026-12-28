import { randomUUID } from 'node:crypto'
import { request } from '@playwright/test'
import { CAMERA, examplePhoto, withCameraDetails } from '../support/photos'
import { codesFor, connect, expect, Manager, managerEmail, newestCode, test, withDatabase } from './support'

/** Who may read and change what. These talk to the server directly, as an attacker would. */

const PLACE = { kind: 'water', label: 'Water shutoff', absent: false, where: 'Here', notes: '', steps: [], pin: null, rev: 0 }

let networks = 0
async function another(baseURL: string): Promise<Manager> {
  return new Manager(await connect(baseURL, `10.1.${test.info().workerIndex}.${networks++}`))
}

async function signIn(manager: Manager, email: string): Promise<void> {
  const before = codesFor(email).length
  await manager.call('POST', '/api/sign-in/code', { email })
  await manager.call('POST', '/api/sign-in', { email, code: await newestCode(email, before) })
}

test('one manager can’t see, change or share another’s home', async ({ manager, baseURL }) => {
  const home = await manager.exampleHome()
  const { name, places, floors, photos } = await manager.read(home)
  const link = await manager.link(home)
  const stranger = await another(baseURL!)
  await signIn(stranger, managerEmail(50))

  const base = `/api/homes/${home}`
  const { id, ...place } = places[0]!
  const attempts: [string, string, unknown?][] = [
    ['GET', base],
    ['PATCH', base, { name: 'Mine now', was: name }],
    ['DELETE', base],
    ['PUT', `${base}/places/${id}`, place],
    ['PUT', `${base}/places/${randomUUID()}`, PLACE],
    ['PUT', `${base}/floors/${floors[0]!.id}`, { name: 'x', photoId: photos[0]!.id, was: floors[0]! }],
    ['GET', `${base}/photos/${photos[0]!.id}/full.jpg`],
    ['POST', `${base}/links`, { id: randomUUID(), label: '', days: 7, includeAlarm: true }],
    // Asking for a link that exists by its id doesn't give it away.
    ['POST', `${base}/links`, { id: link.id, label: '', days: 7, includeAlarm: true }],
    ['DELETE', `${base}/links/${link.id}`],
    ['GET', `/homes/${home}`],
    ['GET', `/homes/${home}/preview`],
  ]
  for (const [method, path, data] of attempts) {
    expect((await stranger.api.fetch(path, { method, data })).status(), `${method} ${path}`).toBe(404)
  }
  // These answer "ok" for anything that isn't there, so check that they did nothing.
  for (const path of [`places/${id}`, `floors/${floors[0]!.id}`]) await stranger.api.delete(`${base}/${path}`)
  const after = await manager.read(home)
  expect(after.places).toHaveLength(places.length)
  expect(after.places[0]).toEqual(places[0])
  expect(after.floors).toHaveLength(floors.length)
  expect((await stranger.api.get(link.url!)).status()).toBe(200)
})

test('nothing works without signing in', async ({ manager, baseURL }) => {
  const home = await manager.home()
  const visitor = await another(baseURL!)
  const [some, base] = [randomUUID(), `/api/homes/${home}`]
  const attempts: [string, string][] = [
    ['POST', '/api/homes'], ['POST', '/api/homes/example'], ['GET', base], ['PATCH', base], ['DELETE', base],
    ['PUT', `${base}/places/${some}`], ['DELETE', `${base}/places/${some}`], ['PUT', `${base}/floors/${some}`], ['DELETE', `${base}/floors/${some}`],
    ['PUT', `${base}/photos/${some}`], ['DELETE', `${base}/photos/${some}`], ['GET', `${base}/photos/${some}/full.jpg`],
    ['POST', `${base}/links`], ['DELETE', `${base}/links/${some}`],
  ]
  for (const [method, path] of attempts) {
    const response = await visitor.api.fetch(path, { method, data: method === 'GET' ? undefined : {} })
    expect(response.status(), `${method} ${path}`).toBe(401)
  }
  for (const page of ['/homes', '/homes/new', `/homes/${home}`, `/homes/${home}/preview`]) {
    const response = await visitor.api.get(page, { maxRedirects: 0 })
    expect(response.status(), page).toBe(307)
    expect(response.headers().location, page).toContain('/sign-in')
  }
})

test('writes from another website are refused', async ({ manager, baseURL }) => {
  const home = await manager.home()
  const { cookies } = await manager.api.storageState()
  for (const headers of [{ Origin: 'https://evil.example' }, { Origin: baseURL!, 'Sec-Fetch-Site': 'cross-site' }]) {
    const site = await request.newContext({ baseURL, extraHTTPHeaders: headers as unknown as Record<string, string>, storageState: { cookies, origins: [] } })
    expect((await site.delete(`/api/homes/${home}`)).status()).toBe(403)
  }
  expect((await manager.read(home)).id).toBe(home)
})

test('only listed addresses get a code, and nobody can tell which those are', async ({ baseURL }) => {
  const visitor = await another(baseURL!)
  const [listed, unknown] = [managerEmail(51), 'someone@example.com']
  const answers = await Promise.all([listed, unknown].map((email) => visitor.api.post('/api/sign-in/code', { data: { email } })))
  expect(await answers[1]!.text()).toBe(await answers[0]!.text())
  await newestCode(listed)
  expect(codesFor(unknown)).toEqual([])
  const wrong = await Promise.all([listed, unknown].map((email) => visitor.api.post('/api/sign-in', { data: { email, code: '000000' } })))
  expect(await wrong[1]!.text()).toBe(await wrong[0]!.text())
})

test('a code works once, and stops after three wrong tries', async ({ baseURL }) => {
  const email = managerEmail(52)
  const visitor = await another(baseURL!)
  await visitor.call('POST', '/api/sign-in/code', { email })
  const first = await newestCode(email)
  await visitor.call('POST', '/api/sign-in', { email, code: first })
  expect((await visitor.api.post('/api/sign-in', { data: { email, code: first } })).status()).toBe(400)

  await visitor.call('POST', '/api/sign-in/code', { email })
  const second = await newestCode(email, 1)
  const wrong = second === '111111' ? '222222' : '111111'
  for (let i = 0; i < 3; i++) expect((await visitor.api.post('/api/sign-in', { data: { email, code: wrong } })).status()).toBe(400)
  expect((await visitor.api.post('/api/sign-in', { data: { email, code: second } })).status()).toBe(400)
})

test('only five codes an hour go to one address', async ({ baseURL }) => {
  const visitor = await another(baseURL!)
  const email = managerEmail(53)
  const statuses: number[] = []
  for (let i = 0; i < 6; i++) statuses.push((await visitor.api.post('/api/sign-in/code', { data: { email } })).status())
  expect(statuses).toEqual([200, 200, 200, 200, 200, 429])
})

test('a stranger somewhere else can’t keep a manager from signing in', async ({ baseURL }) => {
  const [stranger, manager] = [await another(baseURL!), await another(baseURL!)]
  const email = managerEmail(57)
  const ask = async (who: Manager) => (await who.api.post('/api/sign-in/code', { data: { email } })).status()
  for (let i = 0; i < 8; i++) await ask(stranger)
  expect(await ask(stranger)).toBe(429)
  const before = codesFor(email).length
  expect(await ask(manager)).toBe(200)
  await newestCode(email, before)

  const guess = () => stranger.api.post('/api/sign-in', { data: { email, code: '000000' } })
  let refused = await guess()
  for (let i = 0; i < 15; i++) refused = await guess()
  expect(refused.status()).toBe(429)
  expect(await refused.text()).toContain('Try again in an hour')
  await signIn(manager, email)
  expect((await manager.api.get('/homes')).status()).toBe(200)
})

test('signing in leaves no trace of the browser, and no address anyone typed', async ({ baseURL }) => {
  const [visitor, typed] = [await another(baseURL!), 'typed-by-someone@example.com']
  await signIn(visitor, managerEmail(58))
  await visitor.call('POST', '/api/sign-in/code', { email: typed })
  const sessions = withDatabase((db) => db.prepare('SELECT ipAddress, userAgent FROM session').all()) as { ipAddress: string | null; userAgent: string | null }[]
  expect(sessions.length).toBeGreaterThan(0)
  for (const { ipAddress, userAgent } of sessions) expect([ipAddress || null, userAgent]).toEqual([null, null])
  expect(JSON.stringify(withDatabase((db) => db.prepare('SELECT * FROM verification').all()))).not.toContain('example.com')
})

test('signing out ends the session itself, not only the cookie', async ({ baseURL }) => {
  const manager = await another(baseURL!)
  await signIn(manager, managerEmail(54))
  const home = await manager.home()
  const { cookies } = await manager.api.storageState()
  await manager.call('POST', '/api/sign-out')
  const thief = await request.newContext({ baseURL, storageState: { cookies, origins: [] } })
  expect((await thief.get(`/api/homes/${home}`)).status()).toBe(401)
})

test('photos are stored without where, when or with what they were taken', async ({ manager }) => {
  const home = await manager.home()
  const photo = await manager.photo(home, 'front', {
    small: withCameraDetails(examplePhoto('front', 'small')),
    full: withCameraDetails(examplePhoto('front')),
  })
  for (const size of ['small', 'full']) {
    const stored = await (await manager.api.get(`/api/homes/${home}/photos/${photo}/${size}.jpg`)).body()
    expect(stored.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]))
    expect(stored.includes('Exif')).toBe(false)
    expect(stored.includes(CAMERA)).toBe(false)
  }
})

test('files that are not photos, or are far too large, are refused', async ({ manager }) => {
  const home = await manager.home()
  const send = (bytes: Buffer, small: number) =>
    manager.api.put(`/api/homes/${home}/photos/${randomUUID()}?small=${small}`, { data: bytes, headers: { 'Content-Type': 'application/octet-stream' } })
  const page = Buffer.from('<!doctype html><script>alert(1)</script>'.repeat(20))
  expect((await send(Buffer.concat([page, page]), page.length)).status()).toBe(415)
  expect((await send(Buffer.alloc(3_000_000), 1000)).status()).toBe(413)
  expect((await manager.api.patch(`/api/homes/${home}`, { data: { name: 'x'.repeat(70_000) } })).status()).toBe(413)
  expect((await manager.read(home)).photos).toEqual([])
})

test('codes are refused by the server too, whatever sent them', async ({ manager }) => {
  const home = await manager.home('Test house', [{ kind: 'alarm', label: 'Security alarm keypad' }])
  const { id, ...place } = (await manager.read(home)).places[0]!
  const response = await manager.api.put(`/api/homes/${home}/places/${id}`, { data: { ...place, notes: 'Code is 4821' } })
  expect(response.status()).toBe(422)
  expect(await response.json()).toMatchObject({ error: 'looks_like_code', field: 'notes' })
  expect(withDatabase((db) => db.prepare('SELECT notes FROM places WHERE id = ?').get(id))).toEqual({ notes: '' })
})

test('a deleted home takes its links and photos with it', async ({ manager }) => {
  const home = await manager.exampleHome()
  const link = await manager.link(home)
  const photo = `${link.url}/p/${(await manager.read(home)).frontPhotoId}/full.jpg`
  expect((await manager.api.get(photo)).status()).toBe(200)
  await manager.call('DELETE', `/api/homes/${home}`)
  expect((await manager.api.get(link.url!)).status()).toBe(404)
  expect((await manager.api.get(photo)).status()).toBe(404)
  const left = withDatabase((db) =>
    ['places', 'photos', 'floors', 'links'].map((table) => (db.prepare(`SELECT count(*) AS n FROM ${table} WHERE property_id = ?`).get(home) as { n: number }).n)
  )
  expect(left).toEqual([0, 0, 0, 0])
})

test('nothing in the database opens a link', async ({ manager }) => {
  const { url } = await manager.link(await manager.home())
  const secret = new URL(url!).pathname.split('/')[2]!
  const rows = withDatabase((db) => JSON.stringify(db.prepare('SELECT * FROM links').all()))
  expect(rows).not.toContain(secret)
})

test('every kind of page is locked down', async ({ manager }) => {
  const home = await manager.exampleHome()
  const { url } = await manager.link(home)
  const nonces = new Set<string>()
  for (const path of ['/', '/sign-in', '/homes', `/homes/${home}`, '/no-such-page', url!, '/s/demo', `/api/homes/${home}`]) {
    const headers = (await manager.api.get(path)).headers()
    expect(headers['content-security-policy'], path).toContain("frame-ancestors 'none'")
    expect(headers['content-security-policy'], path).not.toMatch(/script-src[^;]*'unsafe-(?:inline|eval)'/)
    expect(headers['x-content-type-options'], path).toBe('nosniff')
    expect(headers['referrer-policy'], path).toMatch(/^(?:no-referrer|same-origin)$/)
    expect(headers['cache-control'], path).toMatch(/no-store|private/)
    const nonce = /'nonce-([^']+)'/.exec(headers['content-security-policy']!)?.[1]
    if (nonce) {
      expect(nonces, path).not.toContain(nonce)
      nonces.add(nonce)
    }
  }
})
