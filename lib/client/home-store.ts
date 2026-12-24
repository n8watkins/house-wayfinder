import type { Kind } from '../kinds'
import type { LinkDays } from '../limits'
import type { Floor, Photo, Place, Property, ShareLink } from '../model'
import { api, ApiError, isTemporary } from './api'
import { Drafts } from './drafts'
import { preparePhoto, type PreparedPhoto } from './image'
import { Saver, type Outcome } from './saver'
import { UploadQueue } from './uploads'

export type HomeDetails = Pick<Property, 'name' | 'contactName' | 'contactPhone' | 'frontText' | 'frontPhotoId'>

/** Why something isn't being saved, and what the person can do about it. */
interface Problem {
  message: string
  field?: string
  /** Set when another tab or person saved first: their version, or null if they deleted it. */
  theirs?: Place | null
}

export interface HomeState {
  /** What the editor shows, edits that aren't saved yet included. */
  home: Property
  links: ShareLink[]
  save: 'saved' | 'saving' | 'waiting' | 'signed-out'
  problems: Readonly<Record<string, Problem>>
  /** Photos that are only on this device so far. */
  waiting: ReadonlySet<string>
  /** How many photos this visit has added or picked up, for "9 of 27". */
  uploads: number
  /** Whether those are waiting for signal. */
  stalled: boolean
  /** Photos being made smaller right now. */
  preparing: { done: number; total: number } | null
  /** False when this browser can't keep waiting photos if the page closes. */
  durable: boolean
}

const HOME = 'home'

/**
 * Everything the editor knows about one home, and the way every change gets to
 * the server. Changes show at once and save themselves: views only read
 * `state` and call these methods.
 */
export class HomeStore {
  state: HomeState
  readonly #base: string
  readonly #drafts: Drafts
  readonly #uploads: UploadQueue
  readonly #savers = new Map<string, Saver>()
  readonly #listeners = new Set<() => void>()
  /** Pictures already on this device, shown without asking the server. */
  readonly #local = new Map<string, { small: string; full: string }>()
  #homeChanges: Partial<HomeDetails> = {}
  #signedOut = false

  constructor(home: Property, links: ShareLink[]) {
    this.state = {
      home,
      links,
      save: 'saved',
      problems: {},
      waiting: new Set(),
      uploads: 0,
      stalled: false,
      preparing: null,
      durable: true,
    }
    this.#base = `/api/homes/${home.id}`
    this.#drafts = new Drafts(home.id)
    this.#uploads = new UploadQueue(home.id, {
      onDone: (id) => this.#set({ waiting: without(this.state.waiting, id) }),
      onRefused: (id, message) => {
        this.#set({
          waiting: without(this.state.waiting, id),
          home: { ...this.state.home, photos: this.state.home.photos.filter((photo) => photo.id !== id) },
          problems: { ...this.state.problems, photos: { message } },
        })
      },
      onSignedOut: () => this.#signOut(),
      onStalled: (stalled) => {
        if (stalled !== this.state.stalled) this.#set({ stalled })
      },
    })
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  getState = (): HomeState => this.state

  /** Runs in the browser only: picks up what an earlier visit couldn't send, and listens for signal. */
  start(): () => void {
    this.#restoreDrafts()
    void this.#uploads.restore().then((photos) => {
      if (photos.length === 0) return
      for (const photo of photos) this.#keepPicture(photo.id, new Blob([photo.small]), new Blob([photo.full]))
      this.#addPhotos(photos)
    })
    const retry = () => {
      if (document.visibilityState !== 'visible') return void this.flush()
      this.#uploads.sendNow()
      for (const saver of this.#savers.values()) if (saver.status === 'waiting') void saver.flush()
    }
    window.addEventListener('online', retry)
    document.addEventListener('visibilitychange', retry)
    return () => {
      window.removeEventListener('online', retry)
      document.removeEventListener('visibilitychange', retry)
      this.#uploads.stop()
      void this.flush()
    }
  }

  /** Sends every change now, and waits for the answers. */
  async flush(): Promise<void> {
    await Promise.all([...this.#savers.values()].map((saver) => saver.flush()))
  }

  photoUrl(id: string, size: 'small' | 'full'): string {
    return this.#local.get(id)?.[size] ?? `${this.#base}/photos/${id}/${size}.jpg`
  }

  /* ---- the home itself ---- */

  changeHome(changes: Partial<HomeDetails>): void {
    this.#homeChanges = { ...this.#homeChanges, ...changes }
    this.#drafts.write(HOME, this.#homeChanges)
    this.#set({ home: { ...this.state.home, ...changes } })
    this.#saver(HOME, () => this.#saveHome()).request()
  }

  async #saveHome(): Promise<Outcome> {
    const sending = this.#homeChanges
    this.#homeChanges = {}
    const outcome = await this.#attempt(HOME, () => api('PATCH', this.#base, { body: sending, keepalive: isHidden() }))
    // Newer edits win over the ones that didn't make it.
    if (outcome !== 'done') this.#homeChanges = { ...sending, ...this.#homeChanges }
    if (Object.keys(this.#homeChanges).length === 0) this.#drafts.remove(HOME)
    return outcome
  }

  /* ---- places ---- */

  addPlace(kind: Kind, label: string): string {
    const id = crypto.randomUUID()
    this.#putPlace({ id, kind, label, absent: false, where: '', notes: '', steps: [], pin: null, rev: 0 })
    return id
  }

  changePlace(id: string, change: Partial<Omit<Place, 'id' | 'rev'>>): void {
    const place = this.#place(id)
    if (place) this.#putPlace({ ...place, ...change })
  }

  #putPlace(place: Place): void {
    this.#showPlace(place)
    this.#drafts.write(`place:${place.id}`, place)
    this.#placeSaver(place.id).request()
  }

  #showPlace(place: Place): void {
    const { places } = this.state.home
    const known = places.some(({ id }) => id === place.id)
    this.#set({
      home: { ...this.state.home, places: known ? places.map((p) => (p.id === place.id ? place : p)) : [...places, place] },
    })
  }

  #place(id: string): Place | undefined {
    return this.state.home.places.find((place) => place.id === id)
  }

  #placeSaver(id: string): Saver {
    return this.#saver(`place:${id}`, () => this.#savePlace(id))
  }

  async #savePlace(id: string): Promise<Outcome> {
    const place = this.#place(id)
    // Gone, or waiting for the person to choose between two versions.
    if (!place || this.state.problems[id]?.theirs !== undefined) return 'stop'
    const { id: _, ...body } = place
    return this.#attempt(id, async () => {
      const saved = await api<Place>('PUT', `${this.#base}/places/${id}`, { body, keepalive: isHidden() })
      const now = this.#place(id)
      if (!now) return
      const current = { ...now, rev: saved.rev }
      this.#showPlace(current)
      // Edits made while this was on its way are still unsaved.
      if (now === place) this.#drafts.remove(`place:${id}`)
      else this.#drafts.write(`place:${id}`, current)
    })
  }

  async deletePlace(id: string): Promise<void> {
    if (this.#place(id)?.rev !== 0) await api('DELETE', `${this.#base}/places/${id}`)
    this.#dropPlace(id)
  }

  #dropPlace(id: string): void {
    this.#drafts.remove(`place:${id}`)
    this.#set({
      home: { ...this.state.home, places: this.state.home.places.filter((place) => place.id !== id) },
      problems: omit(this.state.problems, id),
    })
  }

  /** Settles a place that was changed in two places at once. */
  settle(id: string, keep: 'mine' | 'theirs'): void {
    const mine = this.#place(id)
    const theirs = this.state.problems[id]?.theirs
    if (!mine || theirs === undefined) return
    this.#set({ problems: omit(this.state.problems, id) })
    if (keep === 'mine') return this.#putPlace({ ...mine, rev: theirs?.rev ?? 0 })
    if (theirs === null) return this.#dropPlace(id)
    this.#drafts.remove(`place:${id}`)
    this.#showPlace(theirs)
  }

  /* ---- floor plans ---- */

  putFloor(floor: Floor): void {
    const { floors } = this.state.home
    const known = floors.some(({ id }) => id === floor.id)
    this.#set({ home: { ...this.state.home, floors: known ? floors.map((f) => (f.id === floor.id ? floor : f)) : [...floors, floor] } })
    this.#drafts.write(`floor:${floor.id}`, floor)
    this.#floorSaver(floor.id).request(0)
  }

  #floorSaver(id: string): Saver {
    return this.#saver(`floor:${id}`, async () => {
      const floor = this.state.home.floors.find((f) => f.id === id)
      if (!floor) return 'stop'
      const outcome = await this.#attempt(`floor:${id}`, () =>
        api('PUT', `${this.#base}/floors/${id}`, { body: { name: floor.name, photoId: floor.photoId }, keepalive: isHidden() })
      )
      if (outcome === 'done') this.#drafts.remove(`floor:${id}`)
      return outcome
    })
  }

  /** Removes a plan and its pins. The places stay. */
  async deleteFloor(id: string): Promise<void> {
    await this.flush()
    await api('DELETE', `${this.#base}/floors/${id}`)
    this.#drafts.remove(`floor:${id}`)
    const { home } = this.state
    this.#set({
      home: {
        ...home,
        floors: home.floors.filter((floor) => floor.id !== id),
        // The server cleared these pins too, which moved their version on.
        places: home.places.map((place) => (place.pin?.floorId === id ? { ...place, pin: null, rev: place.rev + 1 } : place)),
      },
    })
  }

  /* ---- photos ---- */

  /** Adds photos from the phone, one at a time. Answers with their ids, and how many couldn't be opened. */
  async addFiles(files: File[]): Promise<{ ids: string[]; failed: number }> {
    const ids: string[] = []
    let failed = 0
    for (const [i, file] of files.entries()) {
      this.#set({ preparing: { done: i, total: files.length } })
      try {
        ids.push(await this.addPhoto(await preparePhoto(file)))
      } catch {
        failed++
      }
    }
    this.#set({ preparing: null })
    return { ids, failed }
  }

  async addPhoto({ small, full, width, height, takenAt }: PreparedPhoto): Promise<string> {
    const id = crypto.randomUUID()
    this.#keepPicture(id, small, full)
    this.#addPhotos([{ id, width, height, takenAt }])
    const kept = await this.#uploads.add({
      id, homeId: this.state.home.id, width, height, takenAt,
      small: await small.arrayBuffer(),
      full: await full.arrayBuffer(),
    })
    if (!kept && this.state.durable) this.#set({ durable: false })
    return id
  }

  #addPhotos(photos: Photo[]): void {
    const { home, waiting, uploads } = this.state
    const added = photos
      .filter((photo) => !home.photos.some(({ id }) => id === photo.id))
      .map(({ id, width, height, takenAt }) => ({ id, width, height, takenAt }))
    this.#set({
      // In the order they were taken, which is the order of the walk. Undated ones go last.
      home: { ...home, photos: [...home.photos, ...added].sort((a, b) => (a.takenAt ?? Infinity) - (b.takenAt ?? Infinity) || 0) },
      waiting: new Set([...waiting, ...photos.map(({ id }) => id)]),
      uploads: uploads + photos.length,
    })
  }

  #keepPicture(id: string, small: Blob, full: Blob): void {
    const jpeg = (blob: Blob) => URL.createObjectURL(new Blob([blob], { type: 'image/jpeg' }))
    this.#local.set(id, { small: jpeg(small), full: jpeg(full) })
  }

  async deletePhoto(id: string): Promise<void> {
    await this.flush() // so the server knows which photos are still in use
    await api('DELETE', `${this.#base}/photos/${id}`)
    this.#set({ home: { ...this.state.home, photos: this.state.home.photos.filter((photo) => photo.id !== id) } })
  }

  /* ---- share links ---- */

  async makeLink(input: { label: string; days: LinkDays; includeAlarm: boolean }): Promise<ShareLink> {
    await this.flush()
    const link = await api<ShareLink>('POST', `${this.#base}/links`, { body: input })
    this.#set({ links: [link, ...this.state.links] })
    return link
  }

  async turnOffLink(id: string): Promise<void> {
    await api('DELETE', `${this.#base}/links/${id}`)
    this.#set({ links: this.state.links.map((link) => (link.id === id ? { ...link, revokedAt: Date.now() } : link)) })
  }

  /* ---- saving ---- */

  dismissProblem(key: string): void {
    this.#set({ problems: omit(this.state.problems, key) })
  }

  #saver(key: string, save: () => Promise<Outcome>): Saver {
    let saver = this.#savers.get(key)
    if (!saver) {
      saver = new Saver(save, () => this.#set({}))
      this.#savers.set(key, saver)
    }
    return saver
  }

  /** Sends one change and turns whatever happens into what to do next. */
  async #attempt(key: string, send: () => Promise<unknown>): Promise<Outcome> {
    try {
      await send()
      if (this.state.problems[key]) this.#set({ problems: omit(this.state.problems, key) })
      return 'done'
    } catch (error) {
      if (isTemporary(error)) return 'retry'
      if (!(error instanceof ApiError)) throw error
      if (error.code === 'unauthorized') this.#signOut()
      else if (error.code === 'changed_elsewhere' || (error.code === 'not_found' && this.#place(key))) return this.#compare(key, error)
      else this.#set({ problems: { ...this.state.problems, [key]: { message: error.message, field: error.field } } })
      return 'stop'
    }
  }

  /** Somebody else saved this place first: fetch theirs, so the person can choose. */
  async #compare(id: string, reason: ApiError): Promise<Outcome> {
    try {
      const latest = await api<Property>('GET', this.#base)
      const theirs = latest.places.find((place) => place.id === id) ?? null
      this.#set({ problems: { ...this.state.problems, [id]: { message: reason.message, theirs } } })
      return 'stop'
    } catch (error) {
      if (isTemporary(error)) return 'retry'
      this.#set({ problems: { ...this.state.problems, [HOME]: { message: 'This home was deleted, so changes to it can’t be saved.' } } })
      return 'stop'
    }
  }

  #signOut(): void {
    this.#signedOut = true
    this.#set({})
  }

  #restoreDrafts(): void {
    for (const [key, value] of this.#drafts.all()) {
      const [type, id] = key.split(':')
      if (key === HOME) this.changeHome(value as Partial<HomeDetails>)
      else if (type === 'floor') this.putFloor(value as Floor)
      else if (type === 'place' && id) this.#restorePlace(value as Place)
    }
  }

  #restorePlace(draft: Place): void {
    const saved = this.#place(draft.id)
    const version = saved?.rev ?? 0
    if (version === draft.rev) return this.#putPlace(draft)
    // Saved somewhere else since this draft was written.
    this.#showPlace(draft)
    this.#set({ problems: { ...this.state.problems, [draft.id]: { message: 'This was changed somewhere else.', theirs: saved ?? null } } })
  }

  #set(change: Partial<HomeState>): void {
    const statuses = [...this.#savers.values()].map((saver) => saver.status)
    const save = this.#signedOut ? 'signed-out' : statuses.includes('waiting') ? 'waiting' : statuses.includes('busy') ? 'saving' : 'saved'
    this.state = { ...this.state, ...change, save }
    for (const listener of this.#listeners) listener()
  }
}

const isHidden = () => document.visibilityState === 'hidden'

function without<T>(set: ReadonlySet<T>, value: T): ReadonlySet<T> {
  const next = new Set(set)
  next.delete(value)
  return next
}

function omit<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key))
}
