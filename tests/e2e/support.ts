import { randomUUID } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, request, test as base, type APIRequestContext, type Page } from '@playwright/test'
import type { Place, Property, ShareLink } from '@/lib/model'
import { examplePhoto } from '../support/photos'
import { startNetwork, type Network } from '../support/signal'

const DATABASES = '.wrangler/e2e/state/v3/d1/miniflare-D1DatabaseObject'

/** The test server's own database: for reading sign-in codes, and for moving time along. */
export function withDatabase<T>(work: (db: DatabaseSync) => T): T {
  const file = readdirSync(DATABASES).find((name) => name.endsWith('.sqlite') && name !== 'metadata.sqlite')
  if (!file) throw new Error('The test server has no database yet')
  const db = new DatabaseSync(join(DATABASES, file))
  try {
    // The server doesn't wait for a lock, so a write here has to be over at once.
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA synchronous = OFF')
    return work(db)
  } finally {
    db.close()
  }
}

export const codesFor = (email: string): string[] =>
  withDatabase((db) => db.prepare('SELECT code FROM test_outbox WHERE email = ? ORDER BY id DESC').all(email) as { code: string }[]).map(({ code }) => code)

/** The code is sent after the page has its answer, so it can take a moment. */
export async function newestCode(email: string, sentBefore = 0): Promise<string> {
  await expect.poll(() => codesFor(email).length).toBeGreaterThan(sentBefore)
  return codesFor(email)[0]!
}

/** scripts/e2e-server.mjs lets these addresses in. The first ones are the workers' own; tests that sign in use the last ones. */
export const managerEmail = (n: number) => `manager${n}@example.com`

/** Talks to the server without a browser. Sign-in codes are counted per network, so every caller has its own. */
export function connect(baseURL: string, network: string): Promise<APIRequestContext> {
  // Shorter than a test may take, so a request that gets no answer is named.
  return request.newContext({ baseURL, timeout: 15_000, extraHTTPHeaders: { Origin: baseURL, 'CF-Connecting-IP': network } })
}

export class Manager {
  constructor(readonly api: APIRequestContext) {}

  async call<T>(method: string, path: string, data?: unknown): Promise<T> {
    const response = await this.api.fetch(path, { method, data })
    expect(response.ok(), `${method} ${path}: ${response.status()} ${response.ok() ? '' : await response.text()}`).toBe(true)
    return (await response.json()) as T
  }

  async home(name = 'Test house', places: Pick<Place, 'kind' | 'label'>[] = []): Promise<string> {
    return (await this.call<{ id: string }>('POST', '/api/homes', { id: randomUUID(), name, contactName: 'Dana', contactPhone: '(505) 555-0148', places })).id
  }

  /** The finished example home, with its photos, plans and alarm. */
  async exampleHome(): Promise<string> {
    return (await this.call<{ id: string }>('POST', '/api/homes/example')).id
  }

  read(home: string): Promise<Property> {
    return this.call('GET', `/api/homes/${home}`)
  }

  link(home: string, input: Partial<{ label: string; days: number; includeAlarm: boolean }> = {}): Promise<ShareLink> {
    return this.call('POST', `/api/homes/${home}/links`, { id: randomUUID(), label: '', days: 7, includeAlarm: false, ...input })
  }

  async photo(home: string, picture = 'front', bytes: { small?: Uint8Array; full?: Uint8Array } = {}): Promise<string> {
    const id = randomUUID()
    const small = bytes.small ?? examplePhoto(picture, 'small')
    const response = await this.api.put(`/api/homes/${home}/photos/${id}?small=${small.length}&added=${Date.now()}`, {
      data: Buffer.concat([small, bytes.full ?? examplePhoto(picture)]),
      headers: { 'Content-Type': 'application/octet-stream' },
    })
    await expect(response).toBeOK()
    return id
  }
}

interface WorkerFixtures {
  /** A signed-in manager of this worker's own. */
  manager: Manager
}

interface TestFixtures {
  /** Signs the test's browser in as that manager. */
  signedIn: Page
  /** Bad signal on request: open pages at `network.url` instead of the server's own address. */
  network: Network
  /** Set to true in tests that cause errors on purpose, such as a lost connection. */
  expectErrors: boolean
  quiet: void
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  manager: [
    async ({}, use, { workerIndex, project }) => {
      const baseURL = project.use.baseURL!
      const api = await connect(baseURL, `10.0.${workerIndex >> 8}.${workerIndex & 255}`)
      const email = managerEmail(workerIndex % 50)
      await expect(await api.post('/api/sign-in/code', { data: { email } })).toBeOK()
      await expect(await api.post('/api/sign-in', { data: { email, code: await newestCode(email) } })).toBeOK()
      await use(new Manager(api))
      await api.dispose()
    },
    { scope: 'worker' },
  ],

  signedIn: async ({ page, context, manager }, use) => {
    await context.addCookies((await manager.api.storageState()).cookies)
    await use(page)
  },

  network: async ({ baseURL }, use) => {
    const network = await startNetwork(baseURL!)
    await use(network)
    await network.close()
  },

  expectErrors: [false, { option: true }],

  // Nothing may go wrong quietly: a blocked script or a missing photo fails the test it happened in.
  quiet: [
    async ({ page, expectErrors }, use) => {
      const problems: string[] = []
      page.on('console', (message) => {
        // Playwright's recorder asks for pictures the page has already let go. That comes from no file of ours.
        const isRecorder = !message.location().url && message.text().startsWith("Connecting to 'blob:")
        if (['error', 'warning'].includes(message.type()) && !isRecorder) problems.push(message.text())
      })
      page.on('pageerror', (error) => problems.push(String(error)))
      await use()
      if (!expectErrors) expect(problems).toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

/** Makes a phone's saved copy older than it is, as if it had been opened some time ago. */
export async function ageSavedCopy(page: Page, minutes: number): Promise<void> {
  await changeSavedCopy(page, { 'X-Saved-At': String(Date.now() - minutes * 60_000) })
}

/** What a phone does when signal comes back. The page would otherwise wait a while before it tries again. */
export async function signalReturns(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
}

export async function changeSavedCopy(page: Page, changes: Record<string, string>): Promise<void> {
  await page.evaluate(async (changes) => {
    const cache = await caches.open((await caches.keys())[0]!)
    const saved = (await cache.match('/s/_saved/page'))!
    const headers = new Headers(saved.headers)
    for (const [name, value] of Object.entries(changes)) headers.set(name, value)
    await cache.put('/s/_saved/page', new Response(await saved.blob(), { headers }))
  }, changes)
}

/** Every photo of a place has really been drawn. */
export async function expectPhotosDrawn(page: Page, place: string): Promise<void> {
  const photos = page.locator(`#${place} .photo`)
  await expect(photos).not.toHaveCount(0)
  for (const photo of await photos.all()) {
    await expect.poll(() => photo.locator('img').evaluateAll((images) => images.map((image) => (image as HTMLImageElement).naturalWidth > 0))).toEqual([true])
  }
}
