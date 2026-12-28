import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HomeStore } from '@/lib/client/home-store'
import type { Property, ShareLink, Step } from '@/lib/model'
import { addHome, elsewhere, FakeStorage, readHome, Signal, startServer } from '../support/app'
import { aStep } from '../support/home'

/**
 * Two devices change one home at random, on lines that lose requests or
 * answers or deliver them late, with pages that are closed halfway. Whatever
 * happens, nothing is replaced by somebody who hasn't seen it, no screen goes
 * back to something older, "saved" is only said when it is, and nobody is asked
 * about something they replaced already.
 *
 * `RUNS=1000 npx vitest run two-devices` looks further. `FIRST=77 RUNS=1`
 * repeats run 77.
 */
const RUNS = Number(process.env.RUNS ?? 25)
const FIRST = Number(process.env.FIRST ?? 1)
const TURNS = 70
/** "deaf" loses the answers. "late" holds up what is sent, and "slow" the answers. */
const LINES = ['good', 'good', 'none', 'deaf', 'late', 'slow'] as const
const GONE = '(no such step)'

/** The ids of all steps there ever were. */
let everyStep: string[]
const newStep = (): Step => {
  const id = `s${everyStep.length}`
  everyStep.push(id)
  return { ...aStep(null, `Step ${id}`), id }
}

type Values = Record<string, string>

/** Everything that somebody can change, by the name that a question gives it. */
function valuesOf({ places: [place], floors: [floor], ...home }: Property): Values {
  return {
    'Name of the home': home.name,
    'Who to call': home.contactName,
    'Photo of the front door': home.frontPhotoId ?? '',
    Name: floor!.name,
    Picture: floor!.photoId,
    'Where it is': place!.where,
    'What to do there': place!.notes,
    Pin: place!.pin ? String(place!.pin.x) : '',
    'The way there': place!.steps.map(({ id }) => id).join(),
    ...Object.fromEntries(everyStep.map((id) => [`Step ${id}`, place!.steps.find((step) => step.id === id)?.text ?? GONE])),
  }
}

class Device {
  readonly storage = new FakeStorage()
  readonly toServer = new Signal()
  line: (typeof LINES)[number] = 'good'
  heldUp: (() => void)[] = []
  page = { window: new EventTarget(), document: new EventTarget() }
  store!: HomeStore
  close!: () => void
  /** What was on the screen after the last turn. */
  seen!: Values

  constructor(readonly name: 'amber' | 'birch') {}

  readonly fetch = async (path: string, init: RequestInit): Promise<Response> => {
    const { page, line } = this
    if (line === 'none') throw new TypeError('No signal')
    const holdUp = () => new Promise<void>((goOn) => this.heldUp.push(goOn))
    const ask = async () => {
      if (line === 'late') await holdUp()
      underWay++
      const answer = await this.toServer.fetch(path, init).finally(() => underWay--)
      if (line === 'slow') await holdUp()
      return answer
    }
    // As in lib/client/api.ts. What was sent can still arrive after that.
    const tooLong = new Promise<never>((_, giveUp) => {
      if (line === 'late' || line === 'slow') setTimeout(() => giveUp(new TypeError('Too slow')), 20_000)
    })
    const response = await Promise.race([ask(), tooLong])
    if (page !== this.page) return new Promise(() => {}) // the page that asked is closed
    if (line === 'deaf') throw new TypeError('No answer')
    return response
  }

  open({ links, ...property }: Property & { links: ShareLink[] }): void {
    this.page = { window: new EventTarget(), document: Object.assign(new EventTarget(), { visibilityState: 'visible' }) }
    turnTo(this)
    this.store = new HomeStore(property, links)
    this.close = this.store.start()
    this.seen ??= this.shown
  }

  get shown(): Values {
    return valuesOf(this.store.getState().home)
  }

  /** The server's version that an unsaved edit goes on from. */
  goesOnFrom(key: string): Values {
    const [type, detail] = key.split(':')
    const { from } = JSON.parse(this.storage.getItem(Object.keys(this.storage).find((name) => name.includes(`${key}#`))!)!)
    return valuesOf({ ...this.store.getState().home, ...(type === 'home' ? { [detail!]: from } : { [`${type}s`]: [from] }) })
  }

  change(what: string, typed: number): void {
    const { store, name } = this
    const { places: [place], floors: [floor, other] } = store.getState().home
    const words = `${name} ${typed}`
    if (what === 'Name of the home') store.changeHome({ name: words })
    else if (what === 'Who to call') store.changeHome({ contactName: words })
    else if (what === 'Photo of the front door') store.changeHome({ frontPhotoId: randomUUID() })
    else if (what === 'Name') store.changeFloor(floor!.id, { name: words })
    else if (what === 'Picture') store.changeFloor(floor!.id, { photoId: randomUUID() })
    else if (what === 'Where it is') store.changePlace(place!.id, { where: words })
    else if (what === 'What to do there') store.changePlace(place!.id, { notes: words })
    else if (what === 'Pin') store.changePlace(place!.id, { pin: { floorId: other!.id, x: typed / 1000, y: 0 } })
    else store.changePlace(place!.id, ({ steps }) => ({ steps: steps.map((step) => (`Step ${step.id}` === what ? { ...step, text: words } : step)) }))
  }
}

let id: string
let turn: Device
/** From now on, this is the device that all code runs on. */
function turnTo(device: Device): void {
  turn = device
  vi.stubGlobal('window', device.page.window)
  vi.stubGlobal('document', device.page.document)
  vi.stubGlobal('localStorage', device.storage)
  vi.stubGlobal('fetch', device.fetch)
}

/** Requests that the server is working on. */
let underWay: number

/** A clock that goes from one timer to the next, and only when it is told to. */
let now: number
let timers: { at: number; device: Device; page: Device['page']; work: () => void }[]
function tick(): void {
  const next = timers.reduce((first, timer) => (timer.at < first.at ? timer : first), timers[0]!)
  if (!next) return
  timers = timers.filter((timer) => timer !== next)
  now = next.at
  if (next.page !== next.device.page) return tick() // that page is closed
  turnTo(next.device)
  next.work()
}

/** Until nothing happens any more, or one device's work would go on in the other one's turn. */
async function settled(): Promise<void> {
  for (let quiet = 0; quiet < 6; quiet = underWay > 0 ? 0 : quiet + 1) await new Promise(setImmediate)
}

beforeEach(async () => {
  everyStep = []
  timers = []
  now = underWay = 0
  vi.stubGlobal('setTimeout', (work: () => void, after: number) => {
    const timer = { at: now + after, device: turn, page: turn.page, work }
    timers.push(timer)
    return timer
  })
  vi.stubGlobal('clearTimeout', (timer: unknown) => (timers = timers.filter((other) => other !== timer)))
  await startServer()
  const home = await addHome()
  id = home.id
  await elsewhere('PUT', `/api/homes/${id}/places/${home.places[0]!.id}`, { ...home.places[0], steps: [newStep(), newStep(), newStep()] })
  await elsewhere('PUT', `/api/homes/${id}/floors/${randomUUID()}`, { name: 'Main floor', photoId: randomUUID(), was: null })
  // The pin goes on a plan that nobody turns: turning one takes its pins off, on purpose.
  await elsewhere('PUT', `/api/homes/${id}/floors/ffffffff-ffff-4fff-bfff-ffffffffffff`, { name: 'Other floor', photoId: randomUUID(), was: null })
})
afterEach(() => void vi.unstubAllGlobals())

/** Random, but the same again for the same seed. */
function randomFrom(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32) * below)
  }
}

/** Which values somebody replaced while they could see them. */
class History {
  readonly #replaced = new Map<string, Set<string>>()

  replace(what: string, by: string, value: string): void {
    const values = this.#replaced.get(`${what}|${by}`) ?? new Set()
    this.#replaced.set(`${what}|${by}`, by === value ? values : values.add(value))
  }

  /** Whether `value` is `earlier`, or replaced it, or replaced what replaced it. */
  comesAfter(what: string, value: string, earlier: string): boolean {
    const seen = new Set([value])
    for (const next of seen) for (const older of this.#replaced.get(`${what}|${next}`) ?? []) seen.add(older)
    return seen.has(earlier)
  }

  /** Whether a value that had been replaced was chosen again. */
  cameBack(what: string, value: string): boolean {
    return [...(this.#replaced.get(`${what}|${value}`) ?? [])].some((older) => this.comesAfter(what, older, value))
  }
}

it.each(Array.from({ length: RUNS }, (_, i) => FIRST + i))('two devices, at random: run %i', async (seed) => {
  const random = randomFrom(seed)
  const pick = <T>(list: readonly T[]) => list[random(list.length)]!
  const history = new History()
  const log: string[] = []
  const story = (claim: string) => `${claim}\n${log.join('\n')}`
  let typed = 0

  const devices = [new Device('amber'), new Device('birch')]
  for (const device of devices) {
    device.open(await readHome(id))
    await settled()
  }
  let stored = valuesOf(await readHome(id))

  const check = async () => {
    const latest = valuesOf(await readHome(id))
    for (const what of Object.keys(latest)) {
      const [value, before] = [latest[what]!, stored[what] ?? GONE]
      expect(history.comesAfter(what, value, before), story(`${what}: “${value}” replaced “${before}” unseen`)).toBe(true)
      for (const { name, store, shown, seen } of devices) {
        const [onScreen, earlier] = [shown[what]!, seen[what] ?? GONE]
        expect(history.comesAfter(what, onScreen, earlier), story(`${what}: ${name}’s screen went from “${earlier}” to “${onScreen}”`)).toBe(true)
        if (store.getState().save !== 'saved') continue
        const claim = story(`${what}: ${name} says “${onScreen}” is saved, but the server has “${value}”`)
        expect(history.comesAfter(what, value, onScreen), claim).toBe(true)
      }
    }
    stored = latest
    for (const device of devices) device.seen = device.shown
  }

  /** The person at a device does something, and sees what was there before. */
  const edit = (device: Device, change: () => void) => {
    const before = device.shown
    change()
    for (const [what, value] of Object.entries(device.shown)) {
      if (value === before[what]) continue
      log.push(`${device.name}: “${value}” over “${before[what] ?? GONE}” in ${what}`)
      history.replace(what, value, before[what] ?? GONE)
    }
  }

  const choose = (device: Device) => {
    const [key, problem] = pick(Object.entries(device.store.getState().problems))
    if (!problem.clashes) throw new Error(story(problem.message))
    const mine = device.shown
    const way = device.store.getState().home.places[0]!.steps
    const keep = pick(['mine', 'theirs'] as const)
    device.store.settle(key, keep)
    const theirs = keep === 'theirs' ? device.shown : device.goesOnFrom(key)
    for (const { what } of problem.clashes) {
      const step = /^Step (\d+)$/.exec(what)
      const about = step ? [`Step ${way[Number(step[1]) - 2]!.id}`] : [key === 'home:name' ? 'Name of the home' : what]
      // One of two routes also decides about the steps that only one of them has.
      if (what === 'The way there') about.push(...Object.keys(mine).filter((name) => (mine[name] === GONE) !== (theirs[name] === GONE)))
      log.push(...about.map((name) => `${device.name} keeps ${keep} for ${name}: “${mine[name]}” or “${theirs[name]}”`))
      for (const name of about) {
        const [my, their] = [mine[name]!, theirs[name]!]
        // Both can have put the steps in the same order. Other values are never the same by chance.
        const isNeedless = what !== 'The way there' && history.comesAfter(name, my, their) && !history.cameBack(name, their)
        expect(isNeedless, story(`${device.name} is asked about something they replaced already`)).toBe(false)
        if (keep === 'mine') history.replace(name, my, their)
        else history.replace(name, their, my)
      }
    }
  }

  const arrive = (device: Device) => {
    log.push(`${device.name}: ${device.heldUp.length} held up requests and answers arrive`)
    turnTo(device)
    for (const goOn of device.heldUp.splice(0)) goOn()
  }
  const look = (device: Device) => {
    log.push(`${device.name} is looked at`)
    device.page.document.dispatchEvent(new Event('visibilitychange'))
  }

  const type = (device: Device) => {
    const { shown } = device
    const what = pick(Object.keys(shown).filter((name) => name !== 'The way there' && shown[name] !== GONE))
    edit(device, () => device.change(what, ++typed))
  }
  const changeWay = (device: Device) => {
    const { id: placeId, steps } = device.store.getState().home.places[0]!
    const at = random(steps.length)
    const others = steps.filter((_, i) => i !== at)
    const ways = [() => steps.toSpliced(at, 0, newStep()), () => others, () => [...others, steps[at]!]]
    edit(device, () => device.store.changePlace(placeId, { steps: ways[steps.length > 2 ? random(3) : 0]!() }))
  }
  const changeLine = (device: Device) => {
    device.line = pick(LINES)
    log.push(`${device.name}: the line is ${device.line}`)
  }
  const wait = () => {
    log.push('time passes')
    tick()
  }
  const answer = (device: Device) => {
    if (Object.keys(device.store.getState().problems).length > 0) choose(device)
  }
  const reload = async (device: Device) => {
    const drawn = await readHome(id)
    log.push(`${device.name} reloads`)
    // The old page goes on until the new one is there.
    for (let i = random(3); i > 0; i--) {
      if (random(2) === 0) arrive(device)
      else tick()
      await settled()
    }
    turnTo(device)
    device.seen = device.shown
    device.close()
    await settled()
    device.open(drawn)
    await settled()
    if (device.line === 'good') return
    // Without signal, this page can't know yet what the one before it saved at the last moment.
    const latest = valuesOf(await readHome(id))
    for (const [what, value] of Object.entries(device.shown)) if (history.comesAfter(what, latest[what]!, device.seen[what]!)) device.seen[what] = value
  }

  const turns = [type, type, type, type, changeWay, changeLine, arrive, look, wait, wait, answer, answer, reload]
  for (let i = 0; i < TURNS; i++) {
    const device = pick(devices)
    turnTo(device)
    await pick(turns)(device)
    await settled()
    await check()
  }

  // Everybody gets signal and answers every question. Then all agree.
  for (const device of devices) device.line = 'good'
  for (let i = 0; i < 40; i++) {
    for (const device of devices) {
      for (const act of [arrive, answer, look, wait]) {
        turnTo(device)
        act(device)
        await settled()
      }
      await check()
    }
  }
  for (const { name, store, shown } of devices) {
    expect({ name, ...store.getState(), shown }, story('In the end, all agree')).toMatchObject({ save: 'saved', problems: {}, shown: stored })
  }
})
