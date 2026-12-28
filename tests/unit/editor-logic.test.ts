import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JUNIPER_HOUSE } from '@/demo/juniper-house'
import { captureTime } from '@/lib/client/image'
import { Saver, type Outcome } from '@/lib/client/saver'
import { safeNext } from '@/lib/next-address'
import { checkHome, nextPlace, placeStatus } from '@/lib/readiness'
import { countsDoors, earlierWords, photoUses, stepsFromPhotos } from '@/lib/routes'
import { buildShareView } from '@/lib/share/view'
import { cleanLine, cleanLines, isPhone } from '@/lib/text'
import { aHome, aPhoto, aPlace, aStep } from '../support/home'
import { examplePhoto, withCameraDetails } from '../support/photos'

const READY = { where: 'Hall', steps: [{ ...aStep('p', 'Go in'), mark: { x: 0.5, y: 0.5 } }] }

describe('making a route from photos', () => {
  it('brings words and rings along when two routes share a stretch', () => {
    const steps = stepsFromPhotos(JUNIPER_HOUSE, ['hall-stairs', 'stairs', 'furnace'])
    const known = JUNIPER_HOUSE.places.find(({ id }) => id === 'electrical')!.steps
    expect(steps[0]).toMatchObject({ text: known[0]!.text, mark: known[0]!.mark })
    // The stairs lead somewhere else this time, so its words could be wrong.
    expect(steps[1]).toMatchObject({ text: '', mark: null })
    expect(steps[2]).toMatchObject({ text: '', photoId: 'furnace' })
  })

  it('offers words from other routes instead of filling them in', () => {
    const water = JUNIPER_HOUSE.places[0]!
    expect(earlierWords(JUNIPER_HOUSE, water, 'stairs')).toEqual(['Go down the stairs. At the bottom, turn left.'])
    expect(earlierWords(JUNIPER_HOUSE, water, 'valve')).toEqual([])
    expect(earlierWords(JUNIPER_HOUSE, water, null)).toEqual([])
  })

  it('notices directions that count doors and say nothing about how they look', () => {
    const counts = ['Go down the hall to the third door on the right.', 'Take the 2nd door', 'First bedroom door on the left', 'It is in the second room']
    const fine = ['Go through this door', 'The second door on the right is the brown one.', 'Take the first door past the closet', 'Go to the first floor room', 'Take the next door']
    expect(counts.filter((words) => !countsDoors(words))).toEqual([])
    expect(fine.filter(countsDoors)).toEqual([])
  })

  it('knows what each photo is used for', () => {
    const uses = photoUses(JUNIPER_HOUSE)
    expect(uses.get('front')).toEqual(['Front door'])
    expect(uses.get('plan-lower')).toEqual(['Plan: Lower level'])
    expect(uses.get('hall')).toEqual(['Water shutoff', 'Fire extinguisher'])
  })
})

describe('what is left to do', () => {
  it('stops a link only when there is nothing to show, or a photo on it is still uploading', () => {
    const empty = aHome({ places: [aPlace({ id: 'w', kind: 'water' })] })
    expect(checkHome(empty, new Set()).needed.map(({ text }) => text)).toEqual(['Map at least one place.'])
    const home = aHome({ photos: [aPhoto('p')], places: [aPlace({ id: 'w', kind: 'water', ...READY })] })
    expect(checkHome(home, new Set()).needed).toEqual([])
    expect(checkHome(home, new Set(['p'])).needed.map(({ text }) => text)).toEqual(['Wait for 1 photo to finish uploading.'])
    expect(checkHome(home, new Set(['unused'])).needed).toEqual([])
  })

  it('lets a pin on a plan be enough, for a home mapped without photos', () => {
    const home = aHome({ photos: [aPhoto('plan')], floors: [{ id: 'f', name: 'Main', photoId: 'plan' }], places: [aPlace({ id: 'w', kind: 'water', pin: { floorId: 'f', x: 0.5, y: 0.5 } })] })
    expect(checkHome(home, new Set()).needed).toEqual([])
  })

  it('suggests pins only while the map has none: other places can be on a floor without a picture', () => {
    const plan = { photos: [aPhoto('p'), aPhoto('plan')], frontPhotoId: 'p', contactPhone: '555 0100', floors: [{ id: 'f', name: 'Main', photoId: 'plan' }] }
    const places = [aPlace({ id: 'w', kind: 'water', ...READY }), aPlace({ id: 'g', kind: 'gas', ...READY }), aPlace({ id: 'e', kind: 'electrical', ...READY })]
    expect(checkHome(aHome({ ...plan, places }), new Set()).better.map(({ text }) => text)).toEqual(['Drop a pin for each place on the map.'])
    const pinned = [{ ...places[0]!, pin: { floorId: 'f', x: 0.5, y: 0.5 } }, ...places.slice(1)]
    expect(checkHome(aHome({ ...plan, places: pinned }), new Set()).better).toEqual([])
  })

  it('asks for shutoffs before anything else, until each is mapped or not there', () => {
    const home = aHome({ frontPhotoId: 'p', photos: [aPhoto('p')], places: [aPlace({ id: 'Water', kind: 'water', ...READY }), aPlace({ id: 'Gas', kind: 'gas' }), aPlace({ id: 'Shed', kind: 'other', where: 'Yard' }), aPlace({ id: 'Boiler', kind: 'hvac' }), aPlace({ id: 'Barn water', kind: 'water' })] })
    const { better, shutoffsReady } = checkHome(home, new Set())
    expect(better.map(({ text }) => text)).toEqual([
      'Gas: map it, or say that this home has no gas.',
      'Add the electrical panel.',
      'Shed: add the photos that lead there.',
      // Nobody would notice these on the link itself: it doesn't mention them.
      'Boiler: not mapped yet, so links leave it out.',
      'Barn water: not mapped yet, so links leave it out.',
      'Make the map: the home from above, with a pin for each place.',
      'Add a phone number, in case someone gets stuck.',
    ])
    expect(shutoffsReady).toBe(false)
  })

  it('names every photo that has not arrived, and calls no shutoff ready without its own', () => {
    const places = [aPlace({ id: 'w', kind: 'water', ...READY }), aPlace({ id: 'g', kind: 'gas', absent: true }), aPlace({ id: 'e', kind: 'electrical', ...READY })]
    const full = aHome({ contactPhone: '555 0100', photos: ['p', 'front', 'plan'].map(aPhoto), frontPhotoId: 'front', floors: [{ id: 'f', name: 'Main', photoId: 'plan' }], places: places.map((place) => ({ ...place, pin: { floorId: 'f', x: 0, y: 0 } })) })
    const left = (...missing: string[]) => checkHome({ ...full, photos: full.photos.filter(({ id }) => !missing.includes(id)) }, new Set())
    expect(left()).toEqual({ needed: [], better: [], shutoffsReady: true })
    expect(left('front').better.map(({ text }) => text)).toEqual([expect.stringMatching(/^The photo of the front door is not here yet/)])
    expect(left('plan').better[0]!.text).toMatch(/^Map of Main: its picture is not here yet/)
    expect(left('p')).toMatchObject({ shutoffsReady: false, better: [{ text: expect.stringMatching(/^w: a photo is not here yet/) }, {}] })
  })

  it('takes a lone space, a pin on a plan that is gone, or photos that never came for nothing', () => {
    for (const place of [{ where: ' ' }, { pin: { floorId: 'gone', x: 0.5, y: 0.5 } }, { steps: [aStep('never')] }]) {
      const home = aHome({ places: [aPlace({ id: 'w', kind: 'water', ...place })] })
      expect(checkHome(home, new Set()).needed.map(({ text }) => text), JSON.stringify(place)).toEqual(['Map at least one place.'])
      expect(buildShareView(home, { includeAlarm: false }).shutoffs[0]!.state).toBe('missing')
    }
  })

  it('goes round to the next place that needs work', () => {
    const home = aHome({ photos: [aPhoto('p')], places: [aPlace({ id: 'a', kind: 'water' }), aPlace({ id: 'b', kind: 'gas', absent: true }), aPlace({ id: 'c', kind: 'electrical', ...READY })] })
    expect(nextPlace(home, 'c')?.id).toBe('a')
    expect(nextPlace(home, 'a')).toBeNull()
    expect(placeStatus(home.places[1]!, home).state).toBe('absent')
  })
})

describe('saving by itself', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  /** A saver whose answers the test gives by hand. */
  function setUp() {
    const answers: ((outcome: Outcome) => void)[] = []
    const save = vi.fn(() => new Promise<Outcome>((resolve) => answers.push(resolve)))
    const saver = new Saver(save, () => {})
    const answer = async (outcome: Outcome) => {
      answers.shift()!(outcome)
      await vi.advanceTimersByTimeAsync(0)
    }
    return { saver, save, answer }
  }

  it('waits for a pause, then saves once', async () => {
    const { saver, save, answer } = setUp()
    for (let i = 0; i < 5; i++) {
      saver.request()
      await vi.advanceTimersByTimeAsync(300)
    }
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(800)
    expect(save).toHaveBeenCalledTimes(1)
    await answer('done')
    expect(saver.status).toBe('idle')
  })

  it('saves again if something changed on the way, but never two at once', async () => {
    const { saver, save, answer } = setUp()
    saver.request(0)
    await vi.advanceTimersByTimeAsync(0)
    saver.request()
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1)
    await answer('done')
    expect(save).toHaveBeenCalledTimes(2)
    await answer('done')
    expect(saver.status).toBe('idle')
  })

  it('keeps trying without signal, and stops when trying again would not help', async () => {
    const { saver, save, answer } = setUp()
    saver.request(0)
    await vi.advanceTimersByTimeAsync(0)
    await answer('retry')
    expect(saver.status).toBe('waiting')
    await vi.advanceTimersByTimeAsync(2000)
    expect(save).toHaveBeenCalledTimes(2)
    await answer('stop')
    await vi.advanceTimersByTimeAsync(120_000)
    expect(save).toHaveBeenCalledTimes(2)
    expect(saver.status).toBe('idle')
  })
})

describe('small parts', () => {
  it('reads when a photo was taken', async () => {
    const taken = new Date(2026, 11, 24, 10, 42, 7)
    expect(await captureTime(new Blob([withCameraDetails(examplePhoto('front'), { taken }) as BlobPart]))).toBe(taken.getTime())
    expect(await captureTime(new Blob([examplePhoto('front') as BlobPart]))).toBeNull()
    expect(await captureTime(new Blob(['not a photo']))).toBeNull()
  })

  it('cleans typed text', () => {
    expect(cleanLine('  Behind \t the\nfurnace\u202e  ')).toBe('Behind the furnace')
    expect(cleanLines('One \r\n\r\n\r\n\r\n two\u0000 \n')).toBe('One\n\ntwo')
  })

  it('knows a phone number when it sees one', () => {
    for (const good of ['(505) 555-0148', '+44 20 7946 0958', '505.555.0148 ext 12', '5550148']) expect(isPhone(good), good).toBe(true)
    // As the contacts app copies them: wrapped in invisible characters, or with a dash that doesn't break.
    for (const copied of ['\u202a(505) 555-0148\u202c', '(505) 555\u20110148', '505\u2013555\u20130148']) expect(isPhone(cleanLine(copied))).toBe(true)
    for (const bad of ['', '911', 'call Dana', '555-01', '4821#']) expect(isPhone(bad), bad).toBe(false)
  })

  it('only goes back to its own pages after signing in', () => {
    const id = '0f0e0d0c-0b0a-4908-8706-050403020100'
    for (const good of ['/homes', '/homes/new', `/homes/${id}`, `/homes/${id}?place=${id}`, `/homes/${id}?share=`]) expect(safeNext(good)).toBe(good)
    for (const bad of [undefined, '', '//evil.example', 'https://evil.example', '/homes//evil.example', '/homes/../s/x', '/\\evil.example', ['/homes/new', 'x']]) {
      expect(safeNext(bad)).toBe('/homes')
    }
  })
})
