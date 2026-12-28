import type { Kind } from '../kinds'
import type { LinkDays } from '../limits'
import type { Floor, HomeDetail, HomeDetails, Photo, Place, Property, ShareLink } from '../model'
import { cleanLine } from '../text'
import { changedBy, isSameContent, isSameFloor, merge, mergeFloors, quoteBoth } from '../versions'
import { api, ApiError } from './api'
import { Drafts, forgetDrafts, noteAdding, takeUnadded } from './drafts'
import { preparePhoto, type PreparedPhoto } from './image'
import { Item, type Problem, type Rules } from './item'
import { forgetWaiting, UploadQueue } from './uploads'

const DETAILS: Record<HomeDetail, string> = {
  name: 'Name',
  contactName: 'Who to call',
  contactPhone: 'Phone number',
  frontText: 'Front door',
  frontPhotoId: 'Photo of the front door',
}
type PlaceChange = Partial<Omit<Place, 'id' | 'rev'>>

export interface HomeState {
  /** What the editor shows, edits that aren't saved yet included. */
  home: Property
  links: ShareLink[]
  /** "refused" means trying again by itself won't help: see `problems`. */
  save: 'saved' | 'saving' | 'waiting' | 'refused' | 'signed-out'
  /** By key: "home", "home:name", "place:<id>" or "floor:<id>". */
  problems: Readonly<Record<string, Problem>>
  /** Photos that are only on this device so far. */
  waiting: ReadonlySet<string>
  /** How many photos this visit has added or picked up, for "9 of 27". */
  uploads: number
  /** Whether those are waiting for signal. */
  stalled: boolean
  /** Photos being made smaller right now. */
  preparing: { done: number; total: number } | null
  /** Something about the photos that the person has to know, until they have read it. */
  photoNews: string | null
  /** False when this browser can't keep waiting photos if the page closes. */
  durable: boolean
}

/** How old the home on the screen may get while somebody is working on it. */
const LOOK_AGAIN_AFTER = 30_000

const HOME = 'home'
const detailKey = (detail: HomeDetail) => `${HOME}:${detail}`
export const placeKey = (id: string) => `place:${id}`
export const floorKey = (id: string) => `floor:${id}`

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
  readonly #items = new Map<string, Item<unknown>>()
  readonly #listeners = new Set<() => void>()
  /** Pictures already on this device, shown without asking the server. */
  readonly #local = new Map<string, { small: string; full: string; file: Blob }>()
  #signedOut = false
  /** Goes up with everything that reaches the server, so an older answer is never taken for news. */
  #changes = 0
  /** The last time it read the home again. The next time waits for it, so a newer answer is never overtaken by an older one. */
  #reading: Promise<unknown> = Promise.resolve()
  /** The pins that were dropped during this visit, by place, and the picture each was dropped on. */
  readonly #dropped = new Map<string, { pin: NonNullable<Place['pin']>; picture: string | undefined }>()
  /** When it last asked what other devices did. */
  #lookedAt = 0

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
      photoNews: null,
      durable: true,
    }
    this.#base = `/api/homes/${home.id}`
    this.#drafts = new Drafts(home.id)
    this.#uploads = new UploadQueue(home.id, {
      onDone: (id) => {
        this.#reached()
        this.#set({ waiting: without(this.state.waiting, id) })
      },
      onRefused: (id, message) => {
        this.#set({
          waiting: without(this.state.waiting, id),
          home: { ...this.state.home, photos: this.state.home.photos.filter((photo) => photo.id !== id) },
          photoNews: `A photo was not added. ${message}`,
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
    for (const [key, draft] of this.#drafts.takeOver()) this.#item(key)?.restore(draft)
    void this.#catchUp()
    const unadded = takeUnadded(this.state.home.id)
    if (unadded > 0) {
      const were = unadded === 1 ? '1 photo was' : `${unadded} photos were`
      this.#set({ photoNews: `${were} not added, because the page was closed too soon. Choose them again. The ones that are here already are skipped.` })
    }
    void this.#uploads.restore().then((photos) => {
      if (photos.length === 0) return
      for (const photo of photos) this.#keepPicture(photo.id, new Blob([photo.small]), new Blob([photo.full]))
      this.#addPhotos(photos)
    })

    const wake = () => void (document.visibilityState === 'visible' ? this.#catchUp() : this.flush())
    // A laptop that lies open next to the phone taking the photos hears nothing until somebody turns to it again.
    const turnedTo = () => void (Date.now() - this.#lookedAt > LOOK_AGAIN_AFTER && this.#catchUp())
    const backFromAnotherPage = (event: PageTransitionEvent) => event.persisted && wake()
    // Photos that aren't ready yet are nowhere but in this page.
    const warn = (event: BeforeUnloadEvent) => {
      if (this.state.preparing || (!this.state.durable && this.state.waiting.size > 0)) event.preventDefault()
    }
    window.addEventListener('online', wake)
    window.addEventListener('pageshow', backFromAnotherPage)
    window.addEventListener('beforeunload', warn)
    document.addEventListener('visibilitychange', wake)
    for (const sign of SIGNS_OF_LIFE) window.addEventListener(sign, turnedTo)
    return () => {
      for (const sign of SIGNS_OF_LIFE) window.removeEventListener(sign, turnedTo)
      window.removeEventListener('online', wake)
      window.removeEventListener('pageshow', backFromAnotherPage)
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', wake)
      this.#uploads.stop()
      void this.flush()
    }
  }

  /** Sends every change now, and waits for the answers. */
  async flush(): Promise<void> {
    await Promise.all([...this.#items.values()].map((item) => item.flush()))
  }

  /**
   * The page is looked at again, or the signal is back: sends what is waiting,
   * then takes in what other devices did. Photos are often taken on a phone
   * while the words are typed on a laptop.
   */
  async #catchUp(): Promise<void> {
    this.#lookedAt = Date.now()
    this.#uploads.sendNow()
    await this.flush()
    const before = this.#changes
    const latest = await this.#latest().catch(() => null)
    if (latest && before === this.#changes) this.#takeIn(latest)
  }

  /** Reads the home again, or answers null if it is gone. */
  async #latest(): Promise<(Property & { links: ShareLink[] }) | null> {
    try {
      const reading = this.#reading.then(() => api<Property & { links: ShareLink[] }>('GET', this.#base))
      this.#reading = reading.catch(() => null)
      const latest = await reading
      if (this.#signedOut) this.#reached()
      return latest
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (error.code === 'unauthorized') this.#signOut()
      if (error.code !== 'not_found') throw error
      this.#setProblem(HOME, { message: 'This home was deleted, so changes to it can’t be saved.' })
      return null
    }
  }

  #takeIn(latest: Property & { links: ShareLink[] }): void {
    const { home, waiting } = this.state
    const mine = home.photos.filter(({ id }) => waiting.has(id))
    const photos = withPhotos(latest.photos, mine)
    this.#set({ links: latest.links, home: { ...home, photos: isSameList(photos, home.photos) ? home.photos : photos } })
    for (const detail of Object.keys(DETAILS) as HomeDetail[]) this.#item(detailKey(detail))!.meet(latest[detail])
    const ids = (...lists: { id: string }[][]) => new Set(lists.flat().map(({ id }) => id))
    for (const id of ids(latest.floors, home.floors)) this.#item(floorKey(id))!.meet(latest.floors.find((floor) => floor.id === id))
    for (const id of ids(latest.places, home.places)) this.#item(placeKey(id))!.meet(latest.places.find((place) => place.id === id))
    this.#dropMisplacedPins()
  }

  photoUrl(id: string, size: 'small' | 'full'): string {
    return this.#local.get(id)?.[size] ?? `${this.#base}/photos/${id}/${size}.jpg`
  }

  /** A photo's own bytes, in the large size. */
  async photoFile(id: string): Promise<Blob> {
    return this.#local.get(id)?.file ?? (await fetch(this.photoUrl(id, 'full'))).blob()
  }

  /* ---- what can be changed ---- */

  changeHome(changes: Partial<HomeDetails>): void {
    for (const [detail, value] of Object.entries(changes)) this.#item(detailKey(detail as HomeDetail))!.change(value)
  }

  addPlace(kind: Kind, label: string): string {
    const id = crypto.randomUUID()
    this.#item(placeKey(id))!.change({ id, kind, label, absent: false, where: '', notes: '', steps: [], pin: null, rev: 0 } satisfies Place)
    return id
  }

  /**
   * `change` can be worked out from the place as it is now. A view that had to
   * wait, for a photo say, remembers it as it was, without what was typed since.
   */
  changePlace(id: string, change: PlaceChange | ((now: Place) => PlaceChange)): void {
    const place = this.state.home.places.find((known) => known.id === id)
    if (!place) return
    const changes = typeof change === 'function' ? change(place) : change
    if (changes.pin) this.#dropped.set(id, { pin: changes.pin, picture: this.#pictureOf(changes.pin.floorId) })
    this.#item(placeKey(id))!.change({ ...place, ...changes })
  }

  #pictureOf(floorId: string): string | undefined {
    return this.state.home.floors.find(({ id }) => id === floorId)?.photoId
  }

  /** Another device turned a plan that got a pin here in the meantime. That pin would now point somewhere else. */
  #dropMisplacedPins(): void {
    const misplaced = this.state.home.places.filter(({ id, pin }) => {
      const mine = this.#dropped.get(id)
      if (!pin || !mine?.picture || pin.floorId !== mine.pin.floorId || pin.x !== mine.pin.x || pin.y !== mine.pin.y) return false
      return this.#pictureOf(pin.floorId) !== mine.picture && this.#pictureOf(pin.floorId) !== undefined
    })
    for (const { id } of misplaced) this.changePlace(id, { pin: null })
    if (misplaced.length === 0) return
    const names = misplaced.map(({ label }) => label).join(', ')
    this.#set({ photoNews: `The floor plan was turned on another device, so a pin dropped here no longer fits. Drop it again: ${names}.` })
  }

  async deletePlace(id: string): Promise<void> {
    await this.#delete(this.#item(placeKey(id))!, `${this.#base}/places/${id}`)
  }

  addFloor(name: string, photoId: string): string {
    const id = crypto.randomUUID()
    this.#item(floorKey(id))!.change({ id, name, photoId } satisfies Floor, 0)
    return id
  }

  changeFloor(id: string, change: Partial<Omit<Floor, 'id'>>): void {
    const floor = this.state.home.floors.find((known) => known.id === id)
    if (floor) this.#item(floorKey(id))!.change({ ...floor, ...change }, 0)
  }

  /** Removes a plan and its pins. The places stay. */
  async deleteFloor(id: string): Promise<void> {
    await this.flush() // the pins, so that the server knows which ones go
    await this.#delete(this.#item(floorKey(id))!, `${this.#base}/floors/${id}`)
    this.#dropPins(id)
  }

  /** The server cleared the pins on a plan along with it, which moved the version of their places on. */
  #dropPins(floorId: string): void {
    const { home } = this.state
    const places = home.places.map((place) => (place.pin?.floorId === floorId ? { ...place, pin: null, rev: place.rev + 1 } : place))
    this.#set({ home: { ...home, places } })
  }

  async #delete(item: Item<unknown>, path: string): Promise<void> {
    // A save that is still on its way would bring it back.
    if (await item.stop()) {
      try {
        await api('DELETE', path)
      } catch (error) {
        void item.flush()
        throw error
      }
      this.#reached()
    }
    item.forget()
    item.rules.drop()
  }

  /** Two versions of something: the person has chosen. */
  settle(key: string, keep: 'mine' | 'theirs'): void {
    const [type, id] = key.split(':') as [string, string]
    const wasDeleted = this.state.problems[key]?.clashes?.length === 0
    if (type === 'floor' && wasDeleted) this.#dropPins(id)
    this.#items.get(key)?.settle(keep)
  }

  /** Deletes the home, and what this device still had of it. */
  async deleteHome(): Promise<void> {
    await api('DELETE', this.#base)
    for (const item of this.#items.values()) item.forget()
    this.#uploads.stop()
    forgetDrafts(this.state.home.id)
    await forgetWaiting(this.state.home.id)
  }

  #item(key: string): Item<unknown> | undefined {
    const known = this.#items.get(key)
    if (known) return known
    const [type, id] = key.split(':') as [string, string]
    const rules = type === 'place' ? this.#placeRules(id) : type === 'floor' ? this.#floorRules(id) : id in DETAILS && this.#detailRules(id as HomeDetail)
    if (!rules) return undefined
    const item: Item<unknown> = new Item<unknown>(key, rules as Rules<unknown>, {
      drafts: this.#drafts,
      compare: () => this.#compare(item),
      setProblem: (about, problem) => this.#setProblem(about, problem),
      onChange: () => this.#set({}),
      onSaved: () => this.#reached(),
      onSignedOut: () => this.#signOut(),
    })
    this.#items.set(key, item)
    return item
  }

  #placeRules(id: string): Rules<Place> {
    return {
      ...this.#inList('places', id),
      send: ({ id: _, ...body }) => api<Place>('PUT', `${this.#base}/places/${id}`, { body, keepalive: isHidden() }),
      isSame: isSameContent,
      merge,
      asNew: (place) => ({ ...place, rev: 0 }),
    }
  }

  #floorRules(id: string): Rules<Floor> {
    return {
      ...this.#inList('floors', id),
      send: async (floor, was) => {
        const { name, photoId } = floor
        await api('PUT', `${this.#base}/floors/${id}`, { body: { name, photoId, was: was ?? null }, keepalive: isHidden() })
        return floor
      },
      isSame: isSameFloor,
      merge: mergeFloors,
      asNew: (floor) => floor,
    }
  }

  #detailRules(detail: HomeDetail): Rules<string | null> {
    const isSame = (one: string | null, other: string | null) => (one && cleanLine(one)) === (other && cleanLine(other))
    const describe = (mine: string | null, theirs: string | null) =>
      detail === 'frontPhotoId'
        ? { mine: mine === null ? 'none' : 'as on this device', theirs: theirs === null ? 'none' : 'another one' }
        : quoteBoth(mine ?? '', theirs ?? '')
    return {
      read: () => this.state.home[detail],
      show: (value) => this.#set({ home: { ...this.state.home, [detail]: value } }),
      drop: () => {},
      send: async (value, was) => {
        await api('PATCH', this.#base, { body: { [detail]: value, was }, keepalive: isHidden() })
        return value
      },
      isSame,
      // It is one thing: if both sides changed it, a person has to choose.
      merge: (known, mine, theirs, keep) => {
        const who = changedBy(known, mine, theirs, isSame)
        const clash = { what: DETAILS[detail], ...describe(mine, theirs) }
        return { value: who === 'them' || (who === 'both' && keep === 'theirs') ? theirs : mine, clashes: who === 'both' ? [clash] : [] }
      },
      asNew: (value) => value,
    }
  }

  /** How a place or a floor is read, shown and dropped: by its id, in the list it is in. */
  #inList<K extends 'places' | 'floors'>(list: K, id: string) {
    type One = Property[K][number]
    const all = () => this.state.home[list] as One[]
    const replace = (next: One[]) => this.#set({ home: { ...this.state.home, [list]: next } })
    return {
      read: () => all().find((one) => one.id === id),
      show: (value: One) => replace(all().some((one) => one.id === id) ? all().map((one) => (one.id === id ? value : one)) : [...all(), value]),
      drop: () => replace(all().filter((one) => one.id !== id)),
    }
  }

  /* ---- photos ---- */

  /**
   * Adds photos from the phone, one at a time, and answers with their ids. One
   * that is here already isn't added again. That and any trouble is told in
   * `photoNews`, because the person may have moved on to another view by then.
   */
  async addFiles(files: File[]): Promise<string[]> {
    const { id: homeId, photos: before } = this.state.home
    const ids: string[] = []
    let [failed, known] = [0, 0]
    this.#set({ photoNews: null })
    for (const [i, file] of files.entries()) {
      this.#set({ preparing: { done: i, total: files.length } })
      noteAdding(homeId, files.length - i)
      try {
        const photo = await preparePhoto(file)
        const twin = before.find((other) => isSamePhoto(other, photo))
        if (twin) known++
        ids.push(twin ? twin.id : await this.addPhoto(photo))
      } catch {
        failed++
      }
    }
    noteAdding(homeId, 0)
    this.#set({ preparing: null, photoNews: photoNews({ added: ids.length - known, known, failed, hasPdf: files.some(isPdf) }) })
    return ids
  }

  async addPhoto({ small, full, width, height, takenAt }: PreparedPhoto): Promise<string> {
    const id = crypto.randomUUID()
    this.#keepPicture(id, small, full)
    this.#addPhotos([{ id, width, height, takenAt }])
    const kept = await this.#uploads.add({
      id, homeId: this.state.home.id, width, height, takenAt,
      addedAt: Date.now(),
      small: await small.arrayBuffer(),
      full: await full.arrayBuffer(),
    })
    if (!kept && this.state.durable) this.#set({ durable: false })
    return id
  }

  #addPhotos(photos: Photo[]): void {
    const { home, waiting, uploads } = this.state
    this.#set({
      home: { ...home, photos: withPhotos(home.photos, photos) },
      waiting: new Set([...waiting, ...photos.map(({ id }) => id)]),
      uploads: uploads + photos.length,
    })
  }

  #keepPicture(id: string, small: Blob, full: Blob): void {
    const jpeg = (blob: Blob) => URL.createObjectURL(new Blob([blob], { type: 'image/jpeg' }))
    this.#local.set(id, { small: jpeg(small), full: jpeg(full), file: full })
  }

  async deletePhoto(id: string): Promise<void> {
    await this.flush() // so the server knows which photos are still in use
    await api('DELETE', `${this.#base}/photos/${id}`)
    this.#reached()
    this.#set({ home: { ...this.state.home, photos: this.state.home.photos.filter((photo) => photo.id !== id) } })
  }

  /** The person has read it. */
  dismissPhotoNews(): void {
    this.#set({ photoNews: null })
  }

  /* ---- share links ---- */

  /** `id` is made by the form, so pressing again after a lost answer doesn't leave a second link nobody knows of. */
  async makeLink(input: { id: string; label: string; days: LinkDays; includeAlarm: boolean }): Promise<ShareLink> {
    await this.flush()
    if (this.state.save === 'refused') throw new Error('Some changes are not saved, so a link would not show them. Settle those first.')
    const link = await api<ShareLink>('POST', `${this.#base}/links`, { body: input })
    this.#reached()
    this.#set({ links: [link, ...this.state.links.filter(({ id }) => id !== link.id)] })
    return link
  }

  async turnOffLink(id: string): Promise<void> {
    await api('DELETE', `${this.#base}/links/${id}`)
    this.#reached()
    this.#set({ links: this.state.links.map((link) => (link.id === id ? { ...link, revokedAt: Date.now() } : link)) })
  }

  /* ---- saving ---- */

  /** An item was changed somewhere else, or is gone: finds out what the server has now. */
  async #compare(item: Item<unknown>): Promise<void> {
    const latest = await this.#latest()
    if (!latest) return
    const { home } = this.state
    // The other version can use photos and plans that this page has never heard of.
    const floors = [...home.floors, ...latest.floors.filter((floor) => !home.floors.some(({ id }) => id === floor.id))]
    this.#set({ home: { ...home, floors, photos: withPhotos(home.photos, latest.photos) } })
    const [type, id] = item.key.split(':') as [string, string]
    const theirs = type === 'home' ? latest[id as HomeDetail] : (type === 'place' ? latest.places : latest.floors).find((one) => one.id === id)
    item.meet(theirs)
  }

  /** Something went through, so there is signal and this browser is signed in. */
  #reached(): void {
    this.#changes++
    if (!this.#signedOut) return
    this.#signedOut = false
    this.#set({})
    void this.flush() // what stopped when it was signed out
  }

  #signOut(): void {
    this.#signedOut = true
    this.#set({})
  }

  #setProblem(key: string, problem: Problem | null): void {
    if (problem) this.#set({ problems: { ...this.state.problems, [key]: problem } })
    else if (this.state.problems[key]) this.#set({ problems: omit(this.state.problems, key) })
  }

  #set(change: Partial<HomeState>): void {
    const state = { ...this.state, ...change }
    this.state = { ...state, save: this.#progress(state.problems) }
    for (const listener of this.#listeners) listener()
  }

  #progress(problems: HomeState['problems']): HomeState['save'] {
    if (this.#signedOut) return 'signed-out'
    const statuses = [...this.#items.values()].map((item) => item.status)
    if (statuses.includes('waiting')) return 'waiting'
    if (statuses.includes('busy')) return 'saving'
    return Object.keys(problems).length > 0 ? 'refused' : 'saved'
  }
}

const SIGNS_OF_LIFE = ['pointermove', 'pointerdown', 'keydown']
const isHidden = () => document.visibilityState === 'hidden'
const isPdf = ({ type }: File) => type === 'application/pdf'

/** The same picture chosen twice. Only photos that say when they were taken can be recognised. */
const isSamePhoto = (known: Photo, photo: PreparedPhoto) =>
  photo.takenAt !== null && known.takenAt === photo.takenAt && known.width === photo.width && known.height === photo.height

function photoNews({ added, known, failed, hasPdf }: { added: number; known: number; failed: number; hasPdf: boolean }): string | null {
  const news: string[] = []
  if (failed > 0 && hasPdf) news.push('A PDF is not a photo. Take a screenshot of it and add that.')
  else if (failed > 0) news.push(`We could not open ${failed === 1 ? '1 photo' : `${failed} photos`}. Try again, or take a new one.`)
  if (known > 0) news.push(`${known === 1 ? '1 photo was' : `${known} photos were`} here already.`)
  if (news.length > 0 && added > 0) news.push(added === 1 ? 'The other one was added.' : 'The others were added.')
  return news.join(' ') || null
}

/** In the order they were taken, which is the order of the walk. Undated ones go last, in the order they were chosen. */
function withPhotos(known: Photo[], more: Photo[]): Photo[] {
  const added = more
    .filter((photo) => !known.some(({ id }) => id === photo.id))
    .map(({ id, width, height, takenAt }) => ({ id, width, height, takenAt }))
  return [...known, ...added].sort((a, b) => (a.takenAt ?? Infinity) - (b.takenAt ?? Infinity) || 0)
}

const isSameList = (one: Photo[], other: Photo[]) => one.length === other.length && one.every(({ id }, i) => id === other[i]!.id)

function without<T>(set: ReadonlySet<T>, value: T): ReadonlySet<T> {
  const next = new Set(set)
  next.delete(value)
  return next
}

function omit<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key))
}
