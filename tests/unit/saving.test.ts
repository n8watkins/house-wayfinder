import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { countDrafts, forgetDrafts } from '@/lib/client/drafts'
import { floorKey, HomeStore, placeKey } from '@/lib/client/home-store'
import type { Property, ShareLink, Step } from '@/lib/model'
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

/** Opens the editor, as a page does: with what the server had when it drew the page. */
async function open(drawn?: typeof home): Promise<HomeStore> {
  const { links, ...property } = drawn ?? (await readHome(home.id))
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
/** Another device changes a line about the home. */
const detailElsewhere = (change: object) => elsewhere('PATCH', `/api/homes/${home.id}`, change)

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

  it.each([
    ['going on from it', 'Left wall, low down'],
    ['taking it back', 'Furnace room'],
  ])('is still recognised when another device changed something else since: %s', async (_, next) => {
    await changedElsewhere({ where: 'Furnace room' })
    const store = await open()
    signal.state = 'deaf'
    store.changePlace(water(store).id, { where: 'Left wall' })
    await store.flush()
    await changedElsewhere({ notes: 'Turn it to the right.' })
    signal.state = 'good'
    store.changePlace(water(store).id, { where: next })
    await store.flush()
    expect(store.getState()).toMatchObject({ save: 'saved', problems: {} })
    expect(await saved()).toMatchObject({ where: next, notes: 'Turn it to the right.' })
    expect(water(store)).toMatchObject({ where: next, notes: 'Turn it to the right.' })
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
    await store.flush()
    signal.state = 'good'
    await store.flush()
    expect(await readHome(home.id)).toMatchObject({ name: 'Juniper Hill', contactName: 'Dana' })
  })

  it('that arrives while the next page is being drawn is on that page too', async () => {
    const before = await open()
    const release = signal.hold()
    before.changePlace(water(before).id, { where: 'Left wall' })
    const arrived = before.flush()
    await vi.advanceTimersByTimeAsync(0)
    const drawn = await readHome(home.id)
    release()
    await arrived
    expect(countDrafts().size).toBe(0)
    const store = await open(drawn)
    await vi.waitFor(() => expect(water(store).where).toBe('Left wall'))
  })

  it('does not overwrite what another device saved since', async () => {
    const before = await open()
    signal.state = 'none'
    before.changeHome({ name: 'Juniper Hill', frontText: 'The green door' })
    await before.flush()
    await detailElsewhere({ frontText: 'The green door on the porch', was: '' })
    await detailElsewhere({ contactName: 'Dana', was: '' })
    signal.state = 'good'
    const store = await open()
    await store.flush()
    expect(store.getState().problems).toEqual({
      'home:frontText': expect.objectContaining({ clashes: [{ what: 'Front door', mine: '“The green door”', theirs: '“The green door on the porch”' }] }),
    })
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

  it('from before a sign-out goes along with the next one', async () => {
    const store = await open()
    signIn(null)
    store.changePlace(water(store).id, { where: 'Left wall' })
    await store.flush()
    signIn('manager') // in another window
    store.changeHome({ contactName: 'Dana' })
    await store.flush()
    await vi.waitFor(async () => expect(await saved()).toMatchObject({ where: 'Left wall' }))
    expect(store.getState().save).toBe('saved')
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

  it.each(['mine', 'theirs'] as const)('that changed the same line about the home ask as well: %s', async (keep) => {
    const store = await open()
    await detailElsewhere({ frontText: 'Green side door', was: '' })
    await detailElsewhere({ contactName: 'Dana', was: '' })
    // This page has been open since before that, and nobody has told it.
    store.changeHome({ frontText: 'Front door. Ring first.' })
    await store.flush()
    expect(store.getState().problems['home:frontText']!.clashes).toEqual([
      { what: 'Front door', mine: '“Front door. Ring first.”', theirs: '“Green side door”' },
    ])
    expect(await readHome(home.id)).toMatchObject({ frontText: 'Green side door', contactName: 'Dana' })
    store.settle('home:frontText', keep)
    await store.flush()
    expect(store.getState()).toMatchObject({ save: 'saved', problems: {} })
    expect((await readHome(home.id)).frontText).toBe(keep === 'mine' ? 'Front door. Ring first.' : 'Green side door')
  })

  describe('with one floor plan', () => {
    const [id, upright, turned] = [randomUUID(), randomUUID(), randomUUID()]
    const planElsewhere = (body: object) => elsewhere('PUT', `/api/homes/${home.id}/floors/${id}`, body)
    const plans = async () => (await readHome(home.id)).floors
    beforeEach(() => planElsewhere({ name: 'Main floor', photoId: upright, was: null }))

    it('can turn it on one and rename it on the other', async () => {
      const store = await open()
      await planElsewhere({ name: 'Main floor', photoId: turned, was: { name: 'Main floor', photoId: upright } })
      store.changeFloor(id, { name: 'Basement' })
      await store.flush()
      expect(store.getState()).toMatchObject({ save: 'saved', problems: {}, home: { floors: [{ name: 'Basement', photoId: turned }] } })
      expect(await plans()).toEqual([{ id, name: 'Basement', photoId: turned }])
    })

    it('ask when both gave it another name', async () => {
      const store = await open()
      await planElsewhere({ name: 'Cellar', photoId: upright, was: { name: 'Main floor', photoId: upright } })
      store.changeFloor(id, { name: 'Basement' })
      await store.flush()
      expect(store.getState().problems[floorKey(id)]!.clashes).toEqual([{ what: 'Name', mine: '“Basement”', theirs: '“Cellar”' }])
      expect(await plans()).toMatchObject([{ name: 'Cellar' }])
    })

    it.each(['mine', 'theirs'] as const)('ask before one that was removed comes back: %s', async (keep) => {
      const store = await open()
      signal.state = 'none'
      store.changeFloor(id, { name: 'Basement' })
      await store.flush()
      await elsewhere('DELETE', `/api/homes/${home.id}/floors/${id}`)
      signal.state = 'good'
      await wake(store)
      await vi.waitFor(() => expect(store.getState().problems[floorKey(id)]?.clashes).toEqual([]))
      expect(await plans()).toEqual([])
      store.settle(floorKey(id), keep)
      await store.flush()
      expect(store.getState()).toMatchObject({ save: 'saved', problems: {} })
      expect(await plans()).toEqual(keep === 'mine' ? [{ id, name: 'Basement', photoId: upright }] : [])
      expect(store.getState().home.floors).toHaveLength(keep === 'mine' ? 1 : 0)
    })

    it('see that the pins went with a plan, also when one of them keeps the plan', async () => {
      const pin = { floorId: id, x: 0.25, y: 0.75 }
      await changedElsewhere({ pin })
      const store = await open()
      await elsewhere('DELETE', `/api/homes/${home.id}/floors/${id}`)
      store.changeFloor(id, { name: 'Basement' })
      await store.flush()
      store.settle(floorKey(id), 'mine')
      await store.flush()
      expect(water(store).pin).toBeNull()
      store.changePlace(water(store).id, { pin })
      await store.flush()
      expect(store.getState()).toMatchObject({ save: 'saved', problems: {} })
      expect(await saved()).toMatchObject({ pin })
    })

    it('take a pin off a plan that was turned in the meantime, and say so', async () => {
      const store = await open()
      await planElsewhere({ name: 'Main floor', photoId: turned, was: { name: 'Main floor', photoId: upright } })
      store.changePlace(water(store).id, { pin: { floorId: id, x: 0.9, y: 0.1 } })
      await store.flush()
      await wake(store)
      await vi.waitFor(() => expect(store.getState().photoNews).toMatch(/turned on another device.*Water shutoff/))
      await store.flush()
      expect(await saved()).toMatchObject({ pin: null })
      // One that is dropped on the turned picture stays.
      store.changePlace(water(store).id, { pin: { floorId: id, x: 0.1, y: 0.1 } })
      await wake(store)
      await new Promise(setImmediate)
      expect(await saved()).toMatchObject({ pin: { x: 0.1, y: 0.1 } })
    })

    it('do not mistake a lost answer for the other one', async () => {
      const store = await open()
      const added = randomUUID()
      signal.state = 'deaf'
      store.changeFloor(id, { name: 'Basement' })
      const garage = store.addFloor('Garage', added)
      store.changeHome({ frontPhotoId: upright })
      await store.flush()
      store.changeFloor(id, { photoId: turned })
      store.changeFloor(garage, { name: 'Garage loft' })
      store.changeHome({ frontPhotoId: turned })
      signal.state = 'good'
      await store.flush()
      expect(store.getState()).toMatchObject({ save: 'saved', problems: {} })
      expect(await readHome(home.id)).toMatchObject({
        floors: [{ name: 'Basement', photoId: turned }, { name: 'Garage loft', photoId: added }],
        frontPhotoId: turned,
      })
    })
  })

  it('see each other’s changes when the page is looked at again', async () => {
    const store = await open()
    await changedElsewhere({ where: 'Right wall' })
    await detailElsewhere({ name: 'Juniper Hill', was: 'Juniper House' })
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
    expect(signal.sent).not.toContain('DELETE')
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

  const [first, second] = base.steps as [Step, Step]
  const circle = { x: 0.1, y: 0.1 }
  /** Both versions of the route, put together. The words are `text`, and "o" after them is a circle. */
  const together = (mine: Step[], theirs: Step[], keep: 'mine' | 'theirs' = 'mine', ...sent: Step[][]) => {
    const known = [base, ...sent.map((steps) => ({ ...base, steps }))]
    const { value, clashes } = merge(known, { ...base, steps: mine }, { ...base, steps: theirs, rev: 2 }, keep)
    return { way: value.steps.map(({ text, mark }) => text + (mark ? ' o' : '')), clashes }
  }

  it('takes words from a laptop and circles from a phone, step by step', () => {
    const words = [{ ...first, text: 'Go in and turn right' }, { ...second, text: 'Down the stairs' }]
    const phone = [first, { ...second, mark: circle }]
    const both = { way: ['Go in and turn right', 'Down the stairs o'], clashes: [] }
    expect(together(phone, words)).toEqual(both)
    expect(together(words, phone)).toEqual(both)
    // New steps, a new order or one step less on one side, new words on the other.
    const longer = [first, aStep('c', 'Past the closet'), { ...second, mark: circle }]
    expect(together(longer, words)).toEqual({ way: ['Go in and turn right', 'Past the closet', 'Down the stairs o'], clashes: [] })
    expect(together(words, longer)).toEqual({ way: ['Go in and turn right', 'Past the closet', 'Down the stairs o'], clashes: [] })
    expect(together([second, first], words)).toEqual({ way: ['Down the stairs', 'Go in and turn right'], clashes: [] })
    expect(together(words, [second, first])).toEqual({ way: ['Down the stairs', 'Go in and turn right'], clashes: [] })
    expect(together([second], [first, words[1]!])).toEqual({ way: ['Down the stairs'], clashes: [] })
  })

  it('only leaves a person the steps that both changed, and says which', () => {
    const mine = [{ ...first, text: 'Go in and turn right' }, { ...second, text: 'Down the stairs' }]
    const theirs = [{ ...first, mark: circle }, { ...second, text: 'Down to the cellar' }]
    const clashes = [{ what: 'Step 3', mine: '“Down the stairs”', theirs: '“Down to the cellar”' }]
    expect(together(mine, theirs)).toEqual({ way: ['Go in and turn right o', 'Down the stairs'], clashes })
    expect(together(mine, theirs, 'theirs')).toEqual({ way: ['Go in and turn right o', 'Down to the cellar'], clashes })
    expect(together([first, { ...second, mark: circle }], [first, { ...second, photoId: 'c' }]).clashes).toEqual([
      { what: 'Photo of step 3', mine: 'as on this device', theirs: 'another photo or circle' },
    ])
  })

  it('says what choosing one of two different routes would lose', () => {
    const [closet, freezer] = [aStep('c', 'Past the closet'), aStep('d', 'Left at the freezer')]
    const both = { what: 'The way there', mine: '3 steps, and only here: “Past the closet”', theirs: '3 steps, and only there: “Left at the freezer”' }
    expect(together([first, closet, second], [first, second, freezer])).toEqual({ way: ['Go in', 'Past the closet', 'Go down'], clashes: [both] })
    expect(together([first, closet, second], [first, second, freezer], 'theirs').way).toEqual(['Go in', 'Go down', 'Left at the freezer'])
    // A step that one side took out while the other was writing it.
    const written = { ...second, text: 'Down the stairs' }
    expect(together([first], [first, written])).toEqual({
      way: ['Go in'],
      clashes: [{ what: 'The way there', mine: '1 step', theirs: '2 steps, and only there: “Down the stairs”' }],
    })
    expect(together([first, written], [first])).toEqual({
      way: ['Go in', 'Down the stairs'],
      clashes: [{ what: 'The way there', mine: '2 steps, and only here: “Down the stairs”', theirs: '1 step' }],
    })
    expect(together([first, written], [first], 'theirs').way).toEqual(['Go in'])
    const third = aStep('e')
    const [turned, other] = [[third, first, second], [second, first, { ...third, id: 'f' }]]
    expect(together(turned, other).clashes).toEqual([{ what: 'The way there', mine: 'as on this device', theirs: 'other steps, or in another order' }])
  })

  it('knows its own steps again, one by one, when they come back with somebody else’s changes', () => {
    const [closet, written] = [aStep('c', 'Past the closet'), { ...second, text: 'Down the stairs' }]
    const sent = [first, closet, second]
    const theirs = [{ ...first, mark: circle }, closet, second]
    // What was sent has arrived. Since then this side went on writing, or took back what it had added.
    expect(together([first, { ...closet, text: 'Past the coats' }, written], theirs, 'mine', sent)).toEqual({
      way: ['Go in o', 'Past the coats', 'Down the stairs'],
      clashes: [],
    })
    expect(together([first, second], theirs, 'mine', sent)).toEqual({ way: ['Go in o', 'Go down'], clashes: [] })
    // Taking back a step that they went on writing is for a person to decide.
    expect(together([first, second], [first, { ...closet, text: 'Past the freezer' }, second], 'mine', sent).clashes).toEqual([
      { what: 'The way there', mine: '2 steps', theirs: '3 steps, and only there: “Past the freezer”' },
    ])
  })

  it('shows the part of a long text that differs', () => {
    const notes = 'Turn the red lever until it sits across the pipe. It is stiff, so use both hands and lean on it.'
    const [mine, theirs] = [`${notes} Then call Dana.`, `${notes} Never touch the blue valve.`]
    expect(merge([{ ...base, notes }], { ...base, notes: mine }, { ...base, notes: theirs }, 'mine').clashes).toEqual([
      { what: 'What to do there', mine: '“…hands and lean on it. Then call Dana.”', theirs: '“…hands and lean on it. Never touch the blue valve.”' },
    ])
  })

  it('says so when both moved the pin', () => {
    expect(merge([base], { ...base, pin: null }, { ...base, pin: { floorId: 'f', x: 0.1, y: 0.5 } }, 'mine').clashes).toEqual([
      { what: 'Pin', mine: 'none', theirs: 'in another spot' },
    ])
  })
})
