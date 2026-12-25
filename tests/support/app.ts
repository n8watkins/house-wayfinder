import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { vi } from 'vitest'
import * as homes from '@/app/api/homes/route'
import * as home from '@/app/api/homes/[home]/route'
import * as floor from '@/app/api/homes/[home]/floors/[floor]/route'
import * as links from '@/app/api/homes/[home]/links/route'
import * as link from '@/app/api/homes/[home]/links/[link]/route'
import * as place from '@/app/api/homes/[home]/places/[place]/route'
import { ApiError } from '@/lib/client/api'
import type { Property, ShareLink } from '@/lib/model'

const SITE = 'https://house.example'

/** Who is signed in, and what the Worker has. The API routes themselves are the real ones, on a real SQLite database. */
const server = vi.hoisted(() => ({ manager: 'manager' as string | null, env: {} as CloudflareEnv }))
vi.mock('@/lib/server/env', () => ({ getEnv: () => server.env }))
vi.mock('@/lib/server/session', () => ({
  getVerifiedSession: async () => server.manager && { userId: server.manager, email: `${server.manager}@house.example` },
}))

type Handler = (request: Request, context: { params: Promise<never> }) => Promise<Response>
const ROUTES = {
  '/api/homes': homes,
  '/api/homes/[home]': home,
  '/api/homes/[home]/floors/[floor]': floor,
  '/api/homes/[home]/links': links,
  '/api/homes/[home]/links/[link]': link,
  '/api/homes/[home]/places/[place]': place,
} as unknown as Record<string, Record<string, Handler>>

/** As much of D1 as this app uses. */
function database(): D1Database {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(readFileSync('migrations/0001_init.sql', 'utf8'))
  const prepare = (sql: string, values: SQLInputValue[] = []) => {
    const run = () => {
      const statement = db.prepare(sql)
      // D1 numbers its values, and SQLite here wants numbered ones by name.
      const results = /\?\d/.test(sql) ? statement.all(Object.fromEntries(values.map((value, i) => [`?${i + 1}`, value]))) : statement.all(...values)
      return { results, meta: { changes: db.prepare('SELECT changes() AS changes').get()!.changes } }
    }
    return { bind: (...next: SQLInputValue[]) => prepare(sql, next), run: async () => run(), all: async () => run(), first: async () => run().results[0] ?? null, now: run }
  }
  const batch = async (statements: ReturnType<typeof prepare>[]) => statements.map((statement) => statement.now())
  return { prepare, batch } as unknown as D1Database
}

/** A fresh server with two managers and nothing mapped. */
export async function startServer(): Promise<void> {
  server.manager = 'manager'
  server.env = {
    DB: database(),
    PUBLIC_URL: SITE,
    LINK_SECRET: 'a secret that only these tests use, 40 long',
    MANAGER_LIMITER: { limit: async () => ({ success: true }) },
  } as unknown as CloudflareEnv
  for (const id of ['manager', 'someone-else']) {
    await server.env.DB.prepare('INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES (?, ?, ?, 1, 0, 0)')
      .bind(id, id, `${id}@house.example`)
      .run()
  }
}

export const signIn = (manager: string | null) => void (server.manager = manager)

async function handle(path: string, init: RequestInit): Promise<Response> {
  const parts = path.split('/')
  for (const [pattern, route] of Object.entries(ROUTES)) {
    const names = pattern.split('/')
    if (names.length !== parts.length || names.some((name, i) => !name.startsWith('[') && name !== parts[i])) continue
    const params = Object.fromEntries(names.flatMap((name, i) => (name.startsWith('[') ? [[name.slice(1, -1), parts[i]]] : [])))
    const headers = { ...(init.headers as Record<string, string>), Origin: SITE }
    return route[init.method ?? 'GET']!(new Request(SITE + path, { method: init.method, body: init.body, headers }), { params: Promise.resolve(params as never) })
  }
  throw new Error(`No route for ${path}`)
}

/** Another device of the same manager, which always has signal. */
export async function elsewhere<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await handle(path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
  const answer = (await response.json()) as T & { error?: never; message: string; field?: string }
  if (!response.ok) throw new ApiError(answer.error!, answer.message, answer.field)
  return answer
}

export const readHome = (id: string) => elsewhere<Property & { links: ShareLink[] }>('GET', `/api/homes/${id}`)

/** Adds a home with one place that has some words already, and returns it. */
export async function addHome(): Promise<Property & { links: ShareLink[] }> {
  const id = randomUUID()
  await elsewhere('POST', '/api/homes', { id, name: 'Juniper House', contactName: '', contactPhone: '', places: [{ kind: 'water', label: 'Water shutoff' }] })
  const added = await readHome(id)
  await elsewhere('PUT', `/api/homes/${id}/places/${added.places[0]!.id}`, { ...added.places[0], where: 'Furnace room' })
  return readHome(id)
}

/** The signal of the device under test. */
export class Signal {
  /** "deaf": what is sent arrives, but the answer doesn't come back. */
  state: 'good' | 'none' | 'deaf' = 'good'
  readonly sent: string[] = []
  #held: Promise<void> | undefined

  /** Keeps what is sent from now on under way, until the returned function is called. */
  hold(): () => void {
    let release = () => {}
    this.#held = new Promise((resolve) => (release = resolve))
    return () => {
      this.#held = undefined
      release()
    }
  }

  readonly fetch = async (path: string, init: RequestInit): Promise<Response> => {
    this.sent.push(`${init.method} ${path.split('/').slice(4, 5)}`.trim())
    if (this.state === 'none') throw new TypeError('No signal')
    const isDeaf = this.state === 'deaf'
    await this.#held
    const response = await handle(path, init)
    if (isDeaf) throw new TypeError('No answer')
    return response
  }
}

/** localStorage: its items are its own properties, as in a browser. */
export class FakeStorage {
  [name: string]: unknown
  getItem(name: string): string | null {
    return Object.hasOwn(this, name) ? (this[name] as string) : null
  }
  setItem(name: string, value: string): void {
    this[name] = value
  }
  removeItem(name: string): void {
    delete this[name]
  }
}
