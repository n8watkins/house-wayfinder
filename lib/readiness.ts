import { isShutoff, SHUTOFFS } from './kinds'
import { isMapped, type Place, type Property } from './model'

/** Where in the editor something gets fixed. */
export type Target = { view: 'overview' } | { view: 'place'; id: string } | { view: 'plan'; place: string | null } | { view: 'share' }

export interface Check {
  text: string
  go: Target
}

export interface PlaceStatus {
  state: 'ready' | 'started' | 'empty' | 'absent'
  text: string
}

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/** One line on how far along a place is. */
export function placeStatus(place: Place, home: Property): PlaceStatus {
  if (place.absent) return { state: 'absent', text: 'Not in this home' }
  if (place.steps.length === 0 && !isMapped(place, home)) return { state: 'empty', text: 'Not mapped yet' }
  if (place.steps.length === 0) return { state: 'started', text: 'No photos from the front door yet' }
  if (hasMissingPhoto(place, home)) return { state: 'started', text: 'A photo is not here yet' }
  if (place.where.trim() === '') return { state: 'started', text: 'Say where it is in one line' }
  return { state: 'ready', text: place.where }
}

const isMissing = (photoId: string | null, { photos }: Property): boolean => photoId !== null && !photos.some(({ id }) => id === photoId)
const hasMissingPhoto = (place: Place, home: Property): boolean => place.steps.some(({ photoId }) => isMissing(photoId, home))
/** Chosen on another phone that has not sent it yet, or never will. */
const GET_IT_HERE = 'If you added it on another phone, open this home there. Otherwise choose it again'

export interface Readiness {
  /** Without these there is nothing to share. */
  needed: Check[]
  /** Worth doing, but a partial map with a working shutoff beats no map. */
  better: Check[]
  /** Water, gas and power are each mapped, or not in this home. */
  shutoffsReady: boolean
}

/** How many photos that the map uses are only on this device so far. */
export function photosOnTheWay(home: Property, waiting: ReadonlySet<string>): number {
  const used = new Set([
    home.frontPhotoId,
    ...home.floors.map((floor) => floor.photoId),
    ...home.places.filter((place) => !place.absent).flatMap((place) => place.steps.map((step) => step.photoId)),
  ])
  return [...waiting].filter((id) => used.has(id)).length
}

export function checkHome(home: Property, waiting: ReadonlySet<string>): Readiness {
  const needed: Check[] = []
  const better: Check[] = []
  const mapped = home.places.filter((place) => isMapped(place, home))
  const toPlace = (place: Place): Target => ({ view: 'place', id: place.id })

  if (mapped.length === 0) needed.push({ text: 'Map at least one place.', go: { view: 'overview' } })
  const uploading = photosOnTheWay(home, waiting)
  if (uploading > 0) {
    needed.push({ text: `Wait for ${count(uploading, 'photo', 'photos')} to finish uploading.`, go: { view: 'overview' } })
  }

  if (!home.frontPhotoId && mapped.some((place) => place.steps.length > 0)) {
    better.push({ text: 'Choose the photo of the front door. Every route starts there.', go: { view: 'overview' } })
  }
  if (isMissing(home.frontPhotoId, home)) {
    better.push({ text: `The photo of the front door is not here yet. ${GET_IT_HERE}.`, go: { view: 'overview' } })
  }
  const unmapped = new Set(home.places.filter((place) => !isMapped(place, home) && !place.absent))
  for (const kind of SHUTOFFS) {
    const places = home.places.filter((place) => place.kind === kind)
    if (places.some((place) => !unmapped.has(place))) continue
    const [place] = places
    if (place) {
      unmapped.delete(place)
      const orAbsent = kind === 'gas' ? ', or say that this home has no gas' : ''
      better.push({ text: `${place.label}: ${place.steps.length > 0 ? whatIsMissing(place, home) : `map it${orAbsent}`}.`, go: toPlace(place) })
    } else {
      better.push({ text: `Add the ${kind === 'electrical' ? 'electrical panel' : `${kind} shutoff`}.`, go: { view: 'overview' } })
    }
  }
  for (const place of [...mapped].sort((a, b) => Number(isShutoff(b.kind)) - Number(isShutoff(a.kind)))) {
    const fix = whatIsMissing(place, home)
    if (fix) better.push({ text: `${place.label}: ${fix}.`, go: toPlace(place) })
  }
  // For a missing shutoff the link says so. These it leaves out.
  for (const place of unmapped) better.push({ text: `${place.label}: not mapped yet, so links leave it out.`, go: toPlace(place) })
  for (const { name, photoId } of home.floors) {
    if (!isMissing(photoId, home)) continue
    better.push({ text: `Map of ${name}: its picture is not here yet. ${GET_IT_HERE.replace('choose', 'add')}.`, go: { view: 'plan', place: null } })
  }
  if (home.floors.length === 0) {
    better.push({ text: 'Make the map: the home from above, with a pin for each place.', go: { view: 'plan', place: null } })
  }
  // Once some have one, the others may well be on a floor without a picture.
  if (home.floors.length > 0 && mapped.length > 0 && mapped.every((place) => !place.pin)) {
    better.push({ text: 'Drop a pin for each place on the map.', go: { view: 'plan', place: mapped[0]!.id } })
  }
  if (!home.contactPhone) {
    better.push({ text: 'Add a phone number, in case someone gets stuck.', go: { view: 'overview' } })
  }

  return {
    needed,
    better,
    shutoffsReady: SHUTOFFS.every((kind) =>
      home.places.some((place) => place.kind === kind && ['ready', 'absent'].includes(placeStatus(place, home).state))
    ),
  }
}

/** The one most useful thing to fix in a place that somebody has begun. */
function whatIsMissing(place: Place, home: Property): string | null {
  if (hasMissingPhoto(place, home)) return `a photo is not here yet. ${GET_IT_HERE}`
  if (place.where.trim() === '') return 'say where it is in one line'
  if (place.steps.length === 0) return 'add the photos that lead there'
  const silent = place.steps.filter((step) => step.text.trim() === '').length
  if (silent > 0) return `${count(silent, 'photo has', 'photos have')} no words`
  const arrival = place.steps.at(-1)
  if (arrival?.photoId && !arrival.mark) return 'circle the exact spot on the last photo'
  return null
}

/** The next place that still needs work, going round the list from this one. */
export function nextPlace(home: Property, current: string): Place | null {
  const at = home.places.findIndex((place) => place.id === current)
  const rest = [...home.places.slice(at + 1), ...home.places.slice(0, Math.max(at, 0))]
  return rest.find((place) => ['empty', 'started'].includes(placeStatus(place, home).state)) ?? null
}
