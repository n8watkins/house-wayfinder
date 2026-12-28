/**
 * Unsaved edits, kept in the browser until the server has them, so nothing
 * typed in a basement is lost when the page closes. Text that looks like a code
 * never gets this far (components/Field.tsx).
 */
const PREFIX = 'hw:draft:'
/** How many chosen photos a page still had to get ready. */
const ADDING = 'hw:adding:'

export interface Draft<T> {
  mine: T
  /** What the server had when the edit began. Missing if this is new. */
  from?: T
  /** Every version sent since. Any of them can have arrived without an answer. */
  sent: T[]
}

/** One tab's drafts of one home. Each tab has its own copy, so two tabs can't overwrite each other's. */
export class Drafts {
  readonly #prefix: string
  readonly #tab = `#${crypto.randomUUID().slice(0, 8)}`

  constructor(homeId: string) {
    this.#prefix = `${PREFIX}${homeId}:`
  }

  write<T>(key: string, draft: Draft<T>): void {
    write(this.#prefix + key + this.#tab, draft)
  }

  remove(key: string): void {
    attempt(() => localStorage.removeItem(this.#prefix + key + this.#tab))
  }

  /** Hands over what earlier visits and other tabs left behind. If two of them changed the same thing, the second waits for the next visit. */
  takeOver(): Map<string, Draft<unknown>> {
    const found = new Map<string, Draft<unknown>>()
    attempt(() => {
      for (const name of names(this.#prefix)) {
        if (name.endsWith(this.#tab)) continue
        const key = name.slice(this.#prefix.length, name.lastIndexOf('#'))
        if (found.has(key)) continue
        found.set(key, JSON.parse(localStorage.getItem(name)!) as Draft<unknown>)
        localStorage.removeItem(name)
      }
    })
    return found
  }
}

/** Private browsing or no room: the edit is still on screen, and still being sent. */
function attempt<T>(work: () => T): T | undefined {
  try {
    return work()
  } catch {
    return undefined
  }
}

const write = (name: string, value: unknown) => attempt(() => localStorage.setItem(name, JSON.stringify(value)))
const names = (prefix: string) => Object.keys(localStorage).filter((name) => name.startsWith(prefix))

/** How many unsaved edits this browser has, for each home. */
export function countDrafts(): Map<string, number> {
  const counts = new Map<string, number>()
  for (const name of attempt(() => names(PREFIX)) ?? []) {
    const homeId = name.slice(PREFIX.length).split(':')[0]!
    counts.set(homeId, (counts.get(homeId) ?? 0) + 1)
  }
  return counts
}

/** Forgets the edits of one home, or of all of them. */
export function forgetDrafts(homeId?: string): void {
  attempt(() => {
    const gone = homeId ? [...names(`${PREFIX}${homeId}:`), ADDING + homeId] : [...names(PREFIX), ...names(ADDING)]
    for (const name of gone) localStorage.removeItem(name)
  })
}

/** Notes how many photos still have to be made ready: until then they are only in the page's memory. */
export function noteAdding(homeId: string, left: number): void {
  if (left > 0) write(ADDING + homeId, left)
  else attempt(() => localStorage.removeItem(ADDING + homeId))
}

/** How many photos an earlier visit was closed on. Says so once. */
export function takeUnadded(homeId: string): number {
  const left = Number(attempt(() => localStorage.getItem(ADDING + homeId)) ?? 0)
  noteAdding(homeId, 0)
  return left
}
