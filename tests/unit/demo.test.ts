import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { JUNIPER_HOUSE } from '@/demo/juniper-house'
import { findCode } from '@/lib/guard'
import { cleanJpeg } from '@/lib/jpeg'
import { KIND_INFO } from '@/lib/kinds'
import { TEXT_LIMITS } from '@/lib/limits'
import { checkHome } from '@/lib/readiness'
import { examplePhoto } from '../support/photos'

const { photos, floors, places } = JUNIPER_HOUSE

describe('the example home', () => {
  it('is made up: a phone number kept for fiction, and no address', () => {
    expect(JUNIPER_HOUSE.contactPhone).toMatch(/555-01\d\d$/)
    expect(JUNIPER_HOUSE.name).toContain('made-up')
    expect(JSON.stringify(JUNIPER_HOUSE)).not.toMatch(/\b\d+ \w+ (?:street|st|road|rd|avenue|ave|lane|ln|drive|dr)\b/i)
  })

  it('has nothing left to fix', () => {
    const { needed, better, shutoffsReady } = checkHome(JUNIPER_HOUSE, new Set())
    expect([...needed, ...better]).toEqual([])
    expect(shutoffsReady).toBe(true)
  })

  it.each(places.map((place) => [place.label, place] as const))('%s: its words fit and pass the code guard', (_, place) => {
    const about = `${KIND_INFO[place.kind].name} ${place.label}`
    for (const text of [place.label, place.where, place.notes, ...place.steps.map((step) => step.text)]) expect(findCode(text, about)).toBeNull()
    expect(place.where.length).toBeLessThanOrEqual(TEXT_LIMITS.where)
    expect(place.notes.length).toBeLessThanOrEqual(TEXT_LIMITS.notes)
    for (const step of place.steps) expect(step.text.length).toBeLessThanOrEqual(TEXT_LIMITS.step)
  })

  it('uses only photos and floors it has', () => {
    const known = new Set(photos.map(({ id }) => id))
    const used = [JUNIPER_HOUSE.frontPhotoId, ...floors.map((floor) => floor.photoId), ...places.flatMap((place) => place.steps.map((step) => step.photoId))]
    for (const id of used) expect(known).toContain(id)
    expect([...known].filter((id) => !used.includes(id))).toEqual([])
    for (const place of places) expect(floors.map(({ id }) => id)).toContain(place.pin?.floorId)
  })

  it.each(photos.map((photo) => [photo.id, photo] as const))('%s: both sizes are there, at the size it says, with no camera details', (id, photo) => {
    expect(existsSync(`public/s/demo/p/${id}`)).toBe(true)
    const full = cleanJpeg(examplePhoto(id))
    expect(full).toMatchObject({ width: photo.width, height: photo.height })
    expect(cleanJpeg(examplePhoto(id, 'small'), 480)).not.toBeNull()
    expect(Buffer.from(examplePhoto(id)).includes('Exif')).toBe(false)
  })
})
