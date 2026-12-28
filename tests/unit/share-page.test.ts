import { describe, expect, it } from 'vitest'
import { JUNIPER_HOUSE } from '@/demo/juniper-house'
import { kindOf } from '@/lib/kinds'
import { offlineUntil } from '@/lib/limits'
import type { Property } from '@/lib/model'
import { html, telHref } from '@/lib/share/html'
import { renderEndedPage, renderSharePage } from '@/lib/share/render'
import { sha256Hex } from '@/lib/security/token'
import { allPlaces, buildShareView, saveOrder, sharedPhotoIds, tellingLines } from '@/lib/share/view'
import { aHome, aPhoto, aPlace, aStep } from '../support/home'

const OPTIONS = { mode: 'link', photos: '/s/token/p/', cache: 'hw-share-test', offlineUntil: 1 } as const
const page = (home: Property, includeAlarm = false) => renderSharePage(buildShareView(home, { includeAlarm }), OPTIONS)
const DAY = 86_400_000

describe('what a link shows', () => {
  it('puts water, gas and power first, whatever order they were added in', () => {
    const view = buildShareView({ ...JUNIPER_HOUSE, places: [...JUNIPER_HOUSE.places].reverse() }, { includeAlarm: true })
    expect(allPlaces(view).slice(0, 3).map(({ kind }) => kind)).toEqual(['water', 'gas', 'electrical'])
  })

  it('says so when a shutoff is not mapped, and when a home has no gas', async () => {
    const home = aHome({ contactName: 'Dana', contactPhone: '(505) 555-0148', places: [aPlace({ id: 'g', kind: 'gas', absent: true }), aPlace({ id: 'w', kind: 'water' })] })
    expect(buildShareView(home, { includeAlarm: false }).shutoffs.map(({ state }) => state)).toEqual(['missing', 'absent', 'missing'])
    const { body } = await page(home)
    expect(body).toContain('No gas in this home')
    expect(body).toContain('Not on this map. Call Dana.')
  })

  it('starts every route at the front door', () => {
    for (const { steps } of allPlaces(buildShareView(JUNIPER_HOUSE, { includeAlarm: true }))) {
      expect(steps[0]).toMatchObject({ text: JUNIPER_HOUSE.frontText, photo: { id: 'front' } })
    }
  })

  it('leaves no trace of the alarm unless the link includes it', async () => {
    const alarm = JUNIPER_HOUSE.places.find(({ kind }) => kind === 'alarm')!
    const without = await page(JUNIPER_HOUSE)
    const withIt = await page(JUNIPER_HOUSE, true)
    for (const trace of [alarm.label, alarm.where, alarm.steps[1]!.text, 'photo="keypad"', 'photo="closet"']) {
      expect(withIt.body).toContain(trace)
      expect(without.body).not.toContain(trace)
    }
    const photos = sharedPhotoIds(buildShareView(JUNIPER_HOUSE, { includeAlarm: false }))
    expect(photos.has('keypad')).toBe(false)
    expect(photos.has('closet')).toBe(false)
    expect(photos.has('front')).toBe(true)
  })

  it('explains how a valve turns only if the manager has not', async () => {
    const water = (notes: string) => page(aHome({ places: [aPlace({ id: 'w', kind: 'water', where: 'Cellar', notes })] })).then(({ body }) => body)
    expect(await water('It is behind the boxes.')).toContain('Round handle: turn it clockwise')
    const explained = await water('Turn the red lever until it sits across the pipe.')
    expect(explained).not.toContain('Round handle')
    expect(explained).toContain('Then open a sink tap to check that the water has stopped.')
    // What keeps people safe around gas always stays.
    const { body } = await page(aHome({ places: [aPlace({ id: 'g', kind: 'gas', where: 'Outside', notes: 'Turn the lever.' })] }))
    expect(body).toContain('Only the gas company or a qualified professional should turn gas back on.')
  })

  it('serves only photos the page uses', () => {
    const home = aHome({ photos: ['used', 'spare'].map(aPhoto), places: [aPlace({ id: 'w', kind: 'water', steps: [aStep('used')] })] })
    expect([...sharedPhotoIds(buildShareView(home, { includeAlarm: true }))]).toEqual(['used'])
  })

  it('points out lines that still mention an alarm that was left out', () => {
    const home = aHome({ places: [aPlace({ id: 'Panel', kind: 'electrical', where: 'Right of the alarm keypad' }), aPlace({ id: 'k', kind: 'alarm', where: 'Closet' })] })
    expect(tellingLines(home, { includeAlarm: false })).toEqual([{ line: 'Right of the alarm keypad', about: 'an alarm' }])
    expect(tellingLines(home, { includeAlarm: true })).toEqual([])
    expect(tellingLines({ ...home, contactName: 'Dana at Apex Alarm Company' }, { includeAlarm: false })).toHaveLength(2)
  })

  it('points out where a key is, but not the kind that turns a valve', () => {
    const home = aHome({ photos: [aPhoto('a')], places: [aPlace({ id: 'w', kind: 'water', where: 'Here', steps: [aStep('a')] })] })
    const lines = (frontText: string) => tellingLines({ ...home, frontText }, { includeAlarm: true })
    for (const text of ['Front door. The spare key is under the blue pot.', 'Keys hang in the garage']) expect(lines(text), text).toEqual([{ line: text, about: 'a key' }])
    for (const text of ['The water key hangs beside it', 'Use a hex key', 'By the key pad', 'The door by the turkey coop']) expect(lines(text), text).toEqual([])
  })

  it('knows a burglar alarm by any name, and one that everyone may find', () => {
    for (const label of ['Alarm panel', 'Burglar alarm', 'Garage key pad', 'Security system', 'Alarm panel by the fire extinguisher', 'ADT panel', 'Siren', 'Arming panel', 'Disarm panel', 'Intrusion panel', 'Key-pad', 'DSC panel', 'Ring base station']) {
      expect(kindOf(label), label).toBe('alarm')
    }
    for (const label of ['Smoke alarm', 'Fire alarm panel', 'Sump pump alarm', 'Pool alarm', 'Pool pump', 'Water heater']) expect(kindOf(label), label).toBe('other')
  })

  it('goes by what a name says first', () => {
    const named = {
      'Gas shutoff by the alarm': 'gas', 'Breaker box, security room': 'electrical', 'Alarm panel by the breaker box': 'alarm',
      'Boiler room alarm keypad': 'alarm', 'Breaker room alarm keypad': 'alarm', 'Main panel (alarm)': 'alarm', 'Thermostat and alarm keypad': 'alarm',
      'Breaker room gas shutoff': 'gas', 'Main shutoff behind the gas meter': 'water', 'Pool house water shutoff': 'water', 'Main valve, pool side': 'water',
      'Breaker box by the gas meter': 'electrical', 'Water main behind the furnace': 'water', 'Furnace gas shutoff': 'gas',
    }
    expect(Object.keys(named).map(kindOf)).toEqual(Object.values(named))
  })

  it('knows the shutoffs by the names people give them', () => {
    const names = {
      gas: ['Gas shut off, guest house', 'Gas cut-off', 'Gas line valve', 'Main gas valve', 'Propane tank', 'Gas (main shutoff)', 'Gas: main shutoff', 'Main shutoff (gas)', 'Main valve for the gas', 'Shutoff for the gas'],
      water: ['Water shut off', 'Main water valve', 'Water line shutoff', 'Main shut-off', 'Curb stop', 'Stopcock', 'Main valve', 'Water: main shutoff', 'Shut off valve for the water', 'Water isolation valve'],
      electrical: ['Breakers', 'Circuit panel', 'Garage sub panel', 'Fusebox', 'Main disconnect', 'Power shut off', 'Consumer unit', 'Electrical main shutoff', 'Power main shutoff', 'Main shutoff for the electricity', 'Service panel', 'Fuse board', 'Main power switch'],
      hvac: ['AC unit', 'Attic air handler', 'Boiler', 'Boiler main valve', 'A/C unit'],
      other: ['Gas fireplace', 'Water heater', 'Water heater shutoff', 'Sprinkler shutoff', 'Backup generator', 'Main entrance', 'Irrigation main valve', 'Sprinkler main shutoff', 'Pool main valve', 'Main valve for the pool', 'Toilet water shutoff'],
    }
    for (const [kind, labels] of Object.entries(names)) for (const label of labels) expect(kindOf(label), label).toBe(kind)
  })

  it('shows the outside first, and no picture that only the hidden alarm has a pin on', () => {
    const names = (home: Parameters<typeof buildShareView>[0], includeAlarm = false) => buildShareView(home, { includeAlarm }).floors.map(({ name }) => name)
    expect(names(JUNIPER_HOUSE)).toEqual(['Outside', 'Main floor', 'Lower level'])
    const alarmAlone = { ...JUNIPER_HOUSE, places: JUNIPER_HOUSE.places.map((place) => (place.kind !== 'alarm' && place.pin?.floorId === 'main' ? { ...place, pin: null } : place)) }
    expect(names(alarmAlone)).toEqual(['Outside', 'Lower level'])
    expect(sharedPhotoIds(buildShareView(alarmAlone, { includeAlarm: false }))).not.toContain('plan-main')
    expect(names(alarmAlone, true)).toContain('Main floor')
  })

  it('saves the map and small photos before anything else', () => {
    const { tasks, needed } = saveOrder(buildShareView(JUNIPER_HOUSE, { includeAlarm: false }))
    expect(tasks.slice(0, 4)).toEqual(['plan-outside/full', 'plan-main/full', 'plan-lower/full', 'valve/small'])
    expect(tasks.slice(needed).every((task) => task.endsWith('/full'))).toBe(true)
    expect(new Set(tasks).size).toBe(tasks.length)
  })
})

describe('the page itself', () => {
  it('shows typed text as text, never as markup', async () => {
    const nasty = '<img src=x onerror=alert(1)>"\'&</script>'
    const home = aHome({
      name: nasty, contactName: nasty, contactPhone: '505 555 0148', frontText: nasty, photos: [aPhoto('a')], floors: [{ id: 'f', name: nasty, photoId: 'a' }],
      places: [aPlace({ id: 'w', kind: 'water', label: nasty, where: nasty, notes: nasty, steps: [{ id: 's', text: nasty, photoId: 'a', mark: null }], pin: { floorId: 'f', x: 0, y: 1 } })],
    })
    const { body } = await page(home)
    expect(body).not.toContain('<img src=x')
    expect(body.match(/<\/script>/g)).toHaveLength(1)
    expect(body).toContain('&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;')
  })

  it('allows its own script and style by hash, and nothing else', async () => {
    const { body, headers } = await page(JUNIPER_HOUSE)
    const policy = headers['Content-Security-Policy']!
    const hash = async (text: string) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).toString('base64')
    const inside = (tag: string) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(body)![1]!
    expect(policy).toContain(`script-src 'sha256-${await hash(inside('script'))}'`)
    expect(policy).toContain(`style-src 'sha256-${await hash(inside('style'))}'`)
    expect(policy).toContain("default-src 'none'")
    expect(body).not.toMatch(/ on\w+="| style="/)
  })

  it('is never kept by anything between us and the phone', async () => {
    const { headers } = await page(JUNIPER_HOUSE)
    expect(headers).toMatchObject({ 'Cache-Control': 'private, no-store, no-transform', 'Referrer-Policy': 'no-referrer' })
    expect(headers['X-Robots-Tag']).toContain('noindex')
  })

  it('gets a new version when anything on it changes', async () => {
    const version = async (home: Property) => (await page(home)).headers['X-Wayfinder-Version']
    expect(await version(JUNIPER_HOUSE)).toBe(await version(structuredClone(JUNIPER_HOUSE)))
    // An update of the app is not a change of the map.
    expect(await version(JUNIPER_HOUSE)).toBe((await sha256Hex(JSON.stringify(buildShareView(JUNIPER_HOUSE, { includeAlarm: false })))).slice(0, 16))
    expect(await version({ ...JUNIPER_HOUSE, contactPhone: '(505) 555-0149' })).not.toBe(await version(JUNIPER_HOUSE))
  })

  it('says the same thing for every link that does not work', async () => {
    const { body, headers } = await renderEndedPage()
    expect(headers['X-Wayfinder-Link']).toBe('ended')
    expect(headers['X-Wayfinder']).toBeUndefined()
    expect(body).toContain('This link doesn’t work any more')
  })
})

describe('small parts', () => {
  it('escapes text and attributes, and refuses anything else', () => {
    expect(html`<a title="${'"><b>'}">${'<b>'}${null}${false}${0}</a>`.source).toBe('<a title="&quot;&gt;&lt;b&gt;">&lt;b&gt;0</a>')
    expect(() => html`${Number.NaN}`).toThrow()
    expect(() => html`${{} as never}`).toThrow()
  })

  it('makes a phone link from digits only', () => {
    expect(telHref('(505) 555-0148')).toBe('tel:5055550148')
    expect(telHref('+1 505-555-0148 ext. 12')).toBe('tel:+15055550148,12')
    expect(telHref('javascript:alert(1)')).toBe('tel:1')
  })

  it('lets a saved copy last 30 days, 7 with the alarm, and never longer than the link', () => {
    expect(offlineUntil({ expiresAt: 365 * DAY, includeAlarm: false }, 0)).toBe(30 * DAY)
    expect(offlineUntil({ expiresAt: 365 * DAY, includeAlarm: true }, 0)).toBe(7 * DAY)
    expect(offlineUntil({ expiresAt: 2 * DAY, includeAlarm: false }, 0)).toBe(2 * DAY)
  })
})
