import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { countDrafts, forgetDrafts } from '@/lib/client/drafts'
import { HomeStore, placeKey } from '@/lib/client/home-store'
import type { Property, ShareLink } from '@/lib/model'
import { isSameContent, merge } from '@/lib/versions'
import { addHome, elsewhere, FakeStorage, readHome, Signal, signIn, startServer } from '../support/app'
import { aPlace, aStep } from '../support/home'

let signal: Signal
let home: Property & { links: ShareLink[] }
let closers: (() => void)[]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  await startServer()
  home = await addHome()
  signal = new Signal()
  closers = []
  vi.stubGlobal('fetch', signal.fetch)
  vi.stubGlobal('localStorage', new FakeStorage())
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
})

afterEach(() => {
  signal.state = 'none'
  for (const close of closers) close()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** Opens the editor, as a page does: with what the server has now. */
async function open(): Promise<HomeStore> {
  const { links, ...property } = await readHome(home.id)
  const store = new HomeStore(property, links)
  closers.push(store.start())
  return store
}

const water = (store: HomeStore) => store.getState().home.places.find(({ id }) => id === home.places[0]!.id)!
const saved = async () => (await readHome(home.id)).places[0]
const wake = async (store: HomeStore) => {
  window.dispatchEvent(new Event('online'))
  await vi.waitFor(() => expect(store.getState().save).not.toBe('saving'))
  await new Promise(setImmediate)
}
const placePath = () => `/api/homes/${home.id}/places/${home.places[0]!.id}`
/** Another device changes the water shutoff. */
const changedElsewhere = async (change: object) => elsewhere('PUT', placePath(), { ...(await saved()), ...change })

describe('a lost answer', () => {
  it('is not mistaken for somebody else’s change', async () => {
    const store = await open()
    signal.state = 'deaf'
    store.changePlace(water(store).id, { where: 'Furnace room, left wall' })
    await store.flush()
    expect(await saved()).toMatchObject({ where: 'Furnace room, left wall' })
    store.changePlace(water(store).id, { where: 'Furnace room, left wall, low down' })
    await store.flush()
    signal.state = 'good'
    store.changePlace(water(store).id, { notes: 'Turn it to the right.' })
    await store.flush()
    expect(store.getState()).toMatchObject({ save: 'saved', problems: {} })
    expect(await saved()).toMatchObject({ where: 'Furnace room, left wall, low down', notes: 'Turn it to the right.' })
  })

  it('is not mistaken for one after the page was closed either', async () => {
    const before = await open()
    signal.state = 'deaf'
    before.changePlace(water(before).id, { where: 'Behind the furnace' })
    await before.flush()
    signal.state = 'none'
    before.changePlace(water(before).id, { where: 'Behind the furnace, low down' })
    signal.state = 'good'
    const store = await open()
    expect(store.getState().problems).toEqual({})
    await store.flush()
    expect(await saved()).toMatchObject({ where: 'Behind the furnace, low down' })
    expect(countDrafts().size).toBe(0)
  })

  it('does not leave a second link', async () => {
    const store = await open()
    const input = { id: randomUUID(), label: 'Sam', days: 7, includeAlarm: false } as const
    signal.state = 'deaf'
    await expect(store.makeLink(input)).rejects.toThrow('No signal')
    signal.state = 'good'
    const link = await store.makeLink(input)
    expect((await readHome(home.id)).links).toEqual([link])
    expect(store.getState().links).toEqual([link])
  })

  it('does not add a home twice', async () => {
    const labels = ['Water shutoff', 'Gas shutoff', 'Boiler', 'Attic hatch']
    const input = { id: randomUUID(), name: 'Maple', contactName: '', contactPhone: '', places: labels.map((label) => ({ kind: 'other', label })) }
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now()) // both within the same millisecond
    await elsewhere('POST', '/api/homes', input)
    await elsewhere('POST', '/api/homes', input)
    clock.mockRestore()
    expect((await readHome(input.id)).places.map(({ label }) => label)).toEqual(labels)
  })
})

describe('an unsaved change', () => {
  it('is kept while an earlier save hangs', async () => {
    const before = await open()
    const release = signal.hold()
    before.changeHome({ name: 'Juniper' })
    void before.flush()
    await vi.advanceTimersByTimeAsync(0)
    before.changeHome({ name: 'Juniper Hill', contactName: 'Dana' })
    // The page is closed now. Whatever was on its way still arrives.
    signal.state = 'none'
    release()
    const store = await open()
    expect(store.getState().home).toMatchObject({ name: 'Juniper Hill', contactName: 'Dana' })
    signal.state = 'good'
    await store.flush()
    expect(await readHome(home.id)).toMatchObject({ name: 'Juniper Hill', contactName: 'Dana' })
  })

  it('does not overwrite what another device saved since', async () => {
    const before = await open()
    signal.state = 'none'
    before.changeHome({ name: 'Juniper Hill', frontText: 'The green door' })
    await before.flush()
    await elsewhere('PATCH', `/api/homes/${home.id}`, { frontText: 'The green door on the porch', contactName: 'Dana' })
    signal.state = 'good'
    const store = await open()
    expect(store.getState().problems).toEqual({
      'home:frontText': expect.objectContaining({ clashes: [{ what: 'Front door', mine: '“The green door”', theirs: '“The green door on the porch”' }] }),
    })
    await store.flush()
    expect(await readHome(home.id)).toMatchObject({ name: 'Juniper Hill', contactName: 'Dana', frontText: 'The green door on the porch' })
    store.settle('home:frontText', 'mine')
    await store.flush()
    expect(store.getState()).toMatchObject({ save: 'saved', problems: {} })
    expect(await readHome(home.id)).toMatchObject({ frontText: 'The green door' })
  })

  it('is kept apart from another tab’s', async () => {
    const [one, two] = [await open(), await open()]
    signal.state = 'none'
    one.changePlace(water(one).id, { where: 'Left wall' })
    two.changePlace(water(two).id, { notes: 'Red handle' })
    two.changeHome({ name: 'Juniper Hill' })
    await Promise.all([one.flush(), two.flush()])
    signal.state = 'good'
    // Each visit picks up one of them: the second meets what the first one saved.
    for (let visit = 0; visit < 2; visit++) await (await open()).flush()
    expect(await saved()).toMatchObject({ where: 'Left wall', notes: 'Red handle' })
    expect((await readHome(home.id)).name).toBe('Juniper Hill')
  })

  it('waits for the manager to sign in again', async () => {
    const store = await open()
    signIn(null)
    store.changePlace(water(store).id, { where: 'Left wall' })
    await store.flush()
    expect(store.getState().save).toBe('signed-out')
    signIn('manager')
    await wake(store)
    expect(store.getState().save).toBe('saved')
    expect(await saved()).toMatchObject({ where: 'Left wall' })
  })

  it('goes with the home it belongs to', async () => {
    const store = await open()
    signal.state = 'none'
    store.changePlace(water(store).id, { where: 'Left wall' })
    await store.flush()
    expect(countDrafts()).toEqual(new Map([[home.id, 1]]))
    forgetDrafts(home.id)
    expect(countDrafts().size).toBe(0)
  })
})

describe('two devices', () => {
  it('can work on different parts of the same place', async () => {
    const store = await open()
    await changedElsewhere({ notes: 'Turn it to the right.', steps: [aStep(null, 'Go down the stairs.')] })
    store.changePlace(water(store).id, { where: 'Left wall' })
    await store.flush()
    expect(store.getState()).toMatchObject({ save: 'saved', problems: {} })
    expect(await saved()).toMatchObject({ where: 'Left wall', notes: 'Turn it to the right.', steps: [{ text: 'Go down the stairs.' }] })
    expect(water(store)).toMatchObject({ where: 'Left wall', notes: 'Turn it to the right.' })
  })

  it.each(['mine', 'theirs'] as const)('that changed the same part leave the choice to a person: %s', async (keep) => {
    const store = await open()
    await changedElsewhere({ where: 'Right wall', notes: 'Turn it to the right.' })
    store.changePlace(water(store).id, { where: 'Left wall', kind: 'other' })
    await store.flush()
    const key = placeKey(water(store).id)
    expect(store.getState().save).toBe('refused')
    expect(store.getState().problems[key]!.clashes).toEqual([{ what: 'Where it is', mine: '“Left wall”', theirs: '“Right wall”' }])
    expect(await saved()).toMatchObject({ where: 'Right wall' })
    store.settle(key, keep)
    await store.flush()
    expect(store.getState()).toMatchObject({ save: 'saved', problems: {} })
    // Only the part they disagreed on was up for choosing.
    expect(await saved()).toMatchObject({ where: keep === 'mine' ? 'Left wall' : 'Right wall', notes: 'Turn it to the right.', kind: 'other' })
  })

  it('see each other’s changes when the page is looked at again', async () => {
    const store = await open()
    await changedElsewhere({ where: 'Right wall' })
    await elsewhere('PATCH', `/api/homes/${home.id}`, { name: 'Juniper Hill' })
    await elsewhere('PUT', `/api/homes/${home.id}/places/${randomUUID()}`, { ...aPlace({ id: '', kind: 'gas', label: 'Gas shutoff' }), rev: 0 })
    await wake(store)
    await vi.waitFor(() => expect(store.getState().home.name).toBe('Juniper Hill'))
    expect(water(store).where).toBe('Right wall')
    expect(store.getState().home.places.map(({ label }) => label)).toEqual(['Water shutoff', 'Gas shutoff'])
  })

  it.each(['mine', 'theirs'] as const)('ask before a deleted place comes back: %s', async (keep) => {
    const store = await open()
    await elsewhere('DELETE', placePath())
    store.changePlace(water(store).id, { where: 'Left wall' })
    await store.flush()
    const key = placeKey(home.places[0]!.id)
    expect(store.getState().problems[key]!.clashes).toEqual([])
    store.settle(key, keep)
    await store.flush()
    expect(store.getState()).toMatchObject({ save: 'saved', problems: {} })
    expect((await readHome(home.id)).places.map(({ where }) => where)).toEqual(keep === 'mine' ? ['Left wall'] : [])
    expect(store.getState().home.places).toHaveLength(keep === 'mine' ? 1 : 0)
  })
})

describe('deleting', () => {
  it('a new place while it is being saved for the first time really deletes it', async () => {
    const store = await open()
    const release = signal.hold()
    const id = store.addPlace('gas', 'Gas shutoff')
    void store.flush()
    await vi.advanceTimersByTimeAsync(0)
    const deleted = store.deletePlace(id)
    release()
    await deleted
    await vi.advanceTimersByTimeAsync(60_000)
    expect((await readHome(home.id)).places).toHaveLength(1)
    expect(store.getState().home.places).toHaveLength(1)
    expect(countDrafts().size).toBe(0)
  })

  it('a place that never reached the server needs no signal', async () => {
    const store = await open()
    const id = store.addPlace('gas', 'Gas shutoff')
    signal.state = 'none'
    await store.deletePlace(id)
    expect(store.getState().home.places).toHaveLength(1)
    expect(signal.sent).toEqual([])
  })

  it('a place without signal leaves it there, and what was typed in it', async () => {
    const store = await open()
    store.changePlace(water(store).id, { where: 'Left wall' })
    signal.state = 'none'
    await expect(store.deletePlace(water(store).id)).rejects.toThrow('No signal')
    signal.state = 'good'
    await store.flush()
    expect(await saved()).toMatchObject({ where: 'Left wall' })
  })
})

describe('putting two versions together', () => {
  const base = aPlace({ id: 'w', kind: 'water', where: 'Hall', steps: [aStep('a', 'Go in'), aStep('b', 'Go down')], pin: { floorId: 'f', x: 0.5, y: 0.5 } })

  it('does not call a space at the end a difference', () => {
    expect(isSameContent(base, { ...base, where: 'Hall ', notes: ' ' })).toBe(true)
  })

  it('says which step differs, or how many there are', () => {
    const differ = (mine: object, theirs: object) => merge(base, { ...base, ...mine }, { ...base, ...theirs, rev: 2 }, 'mine').clashes
    const steps = (last: object) => ({ steps: [base.steps[0], { ...base.steps[1], ...last }] })
    expect(differ(steps({ text: 'Down the stairs' }), steps({ text: 'Down to the cellar' }))).toEqual([{ what: 'Step 3', mine: '“Down the stairs”', theirs: '“Down to the cellar”' }])
    expect(differ({ steps: [] }, { steps: base.steps.slice(0, 1) })).toEqual([{ what: 'The way there', mine: '0 steps', theirs: '1 step' }])
    expect(differ(steps({ mark: { x: 0.1, y: 0.1 } }), steps({ photoId: 'c' }))).toEqual([{ what: 'The way there', mine: 'as on this device', theirs: 'other photos or circles' }])
    expect(differ({ pin: null }, { pin: { floorId: 'f', x: 0.1, y: 0.5 } })).toEqual([{ what: 'Pin', mine: 'none', theirs: 'in another spot' }])
  })
})
