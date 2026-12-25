import type { Photo } from '../model'
import { api, ApiError, isTemporary } from './api'

/**
 * Photos on their way to the server. They wait in the browser's own database,
 * so a phone that loses signal in a basement, or reloads the page after the
 * camera was open, still has them.
 */
export interface WaitingPhoto extends Photo {
  homeId: string
  /** When it was chosen: the order of photos that don't say when they were taken. */
  addedAt: number
  /** ArrayBuffers, not Blobs: Safari has lost stored Blobs. */
  small: ArrayBuffer
  full: ArrayBuffer
}

const STORE = 'uploads'
let connection: Promise<IDBDatabase> | undefined

function database(): Promise<IDBDatabase> {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('house-wayfinder', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('No storage'))
  })
  return connection
}

async function store<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode)
    const request = work(transaction.objectStore(STORE))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('No storage'))
  })
}

const waitingPhotos = (): Promise<WaitingPhoto[]> => store('readonly', (s) => s.getAll() as IDBRequest<WaitingPhoto[]>).catch(() => [])

/** How many photos are still only on this device, for each home. */
export async function countWaiting(): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  for (const { homeId } of await waitingPhotos()) counts.set(homeId, (counts.get(homeId) ?? 0) + 1)
  return counts
}

/** Forgets the photos of one home that was deleted, or all of them: signing out on a shared computer leaves nothing behind. */
export async function forgetWaiting(homeId?: string): Promise<void> {
  const gone = (await waitingPhotos()).filter((photo) => !homeId || photo.homeId === homeId)
  await Promise.all(gone.map(({ id }) => store('readwrite', (s) => s.delete(id)).catch(() => undefined)))
}

interface QueueEvents {
  /** A photo reached the server. */
  onDone: (id: string) => void
  /** The server won't take this one. */
  onRefused: (id: string, message: string) => void
  onSignedOut: () => void
  /** Whether it is waiting for signal. */
  onStalled: (stalled: boolean) => void
}

const AT_ONCE = 2
const RETRY_AFTER = [2_000, 5_000, 15_000, 30_000]

export class UploadQueue {
  #waiting = new Map<string, WaitingPhoto>()
  #sending = new Set<string>()
  #failures = 0
  #timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    readonly homeId: string,
    readonly events: QueueEvents
  ) {}

  /** Picks up what an earlier visit left behind. */
  async restore(): Promise<WaitingPhoto[]> {
    const mine = (await waitingPhotos())
      .filter((photo) => photo.homeId === this.homeId && !this.#waiting.has(photo.id))
      .sort((a, b) => a.addedAt - b.addedAt)
    for (const photo of mine) this.#waiting.set(photo.id, photo)
    this.sendNow()
    return mine
  }

  /** Adds a photo. Resolves to false if this browser can't keep it when the page closes. */
  async add(photo: WaitingPhoto): Promise<boolean> {
    this.#waiting.set(photo.id, photo)
    const kept = await store('readwrite', (s) => s.put(photo)).then(() => true, () => false)
    this.#send()
    return kept
  }

  /** Tries again at once: the signal came back, or the page was opened again. */
  sendNow(): void {
    this.#failures = 0
    clearTimeout(this.#timer)
    this.#send()
  }

  stop(): void {
    clearTimeout(this.#timer)
  }

  #send(): void {
    for (const photo of this.#waiting.values()) {
      if (this.#sending.size >= AT_ONCE) return
      if (!this.#sending.has(photo.id)) void this.#sendOne(photo)
    }
  }

  async #sendOne(photo: WaitingPhoto): Promise<void> {
    this.#sending.add(photo.id)
    const taken = photo.takenAt === null ? '' : `&taken=${photo.takenAt}`
    try {
      await api('PUT', `/api/homes/${this.homeId}/photos/${photo.id}?small=${photo.small.byteLength}&added=${photo.addedAt}${taken}`, {
        bytes: new Blob([photo.small, photo.full], { type: 'application/octet-stream' }),
        timeout: 60_000,
      })
      this.#failures = 0
      this.events.onStalled(false)
      this.#finish(photo.id)
      this.events.onDone(photo.id)
    } catch (error) {
      this.#sending.delete(photo.id)
      if (isTemporary(error)) return this.#later()
      if (error instanceof ApiError && error.code === 'unauthorized') return this.events.onSignedOut()
      this.#finish(photo.id)
      this.events.onRefused(photo.id, error instanceof Error ? error.message : 'That photo could not be saved.')
    }
    this.#send()
  }

  #finish(id: string): void {
    this.#sending.delete(id)
    this.#waiting.delete(id)
    void store('readwrite', (s) => s.delete(id)).catch(() => undefined)
  }

  #later(): void {
    this.events.onStalled(true)
    clearTimeout(this.#timer)
    const wait = RETRY_AFTER[Math.min(this.#failures++, RETRY_AFTER.length - 1)]
    this.#timer = setTimeout(() => this.#send(), wait)
  }
}
