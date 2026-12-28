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
export function placeStatus(place: Place): PlaceStatus {
  if (place.absent) return { state: 'absent', text: 'Not in this home' }
  if (!isMapped(place)) return { state: 'empty', text: 'Not mapped yet' }
  if (place.steps.length === 0) return { state: 'started', text: 'No photos from the front door yet' }
  if (place.where === '') return { state: 'started', text: 'Say where it is in one line' }
  return { state: 'ready', text: place.where }
}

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
    ...home.places.filter(isMapped).flatMap((place) => place.steps.map((step) => step.photoId)),
  ])
  return [...waiting].filter((id) => used.has(id)).length
}

export function checkHome(home: Property, waiting: ReadonlySet<string>): Readiness {
  const needed: Check[] = []
  const better: Check[] = []
  const mapped = home.places.filter(isMapped)
  const toPlace = (place: Place): Target => ({ view: 'place', id: place.id })

  if (mapped.length === 0) needed.push({ text: 'Map at least one place.', go: { view: 'overview' } })
  const uploading = photosOnTheWay(home, waiting)
  if (uploading > 0) {
    needed.push({ text: `Wait for ${count(uploading, 'photo', 'photos')} to finish uploading.`, go: { view: 'overview' } })
  }

  if (!home.frontPhotoId && mapped.some((place) => place.steps.length > 0)) {
    better.push({ text: 'Choose the photo of the front door. Every route starts there.', go: { view: 'overview' } })
  }
  const unmapped = new Set(home.places.filter((place) => !isMapped(place) && !place.absent))
  for (const kind of SHUTOFFS) {
    const places = home.places.filter((place) => place.kind === kind)
    if (places.some((place) => !unmapped.has(place))) continue
    const [place] = places
    if (place) {
      unmapped.delete(place)
      const orAbsent = kind === 'gas' ? ', or say that this home has no gas' : ''
      better.push({ text: `${place.label}: map it${orAbsent}.`, go: toPlace(place) })
    } else {
      better.push({ text: `Add the ${kind === 'electrical' ? 'electrical panel' : `${kind} shutoff`}.`, go: { view: 'overview' } })
    }
  }
  const photos = new Set(home.photos.map(({ id }) => id))
  for (const place of [...mapped].sort((a, b) => Number(isShutoff(b.kind)) - Number(isShutoff(a.kind)))) {
    const fix = whatIsMissing(place, photos)
    if (fix) better.push({ text: `${place.label}: ${fix}.`, go: toPlace(place) })
  }
  // For a missing shutoff the link says so. These it leaves out.
  for (const place of unmapped) better.push({ text: `${place.label}: not mapped yet, so links leave it out.`, go: toPlace(place) })
  // Once some have one, the others may well be outside or on a floor without a plan.
  if (home.floors.length > 0 && mapped.length > 0 && mapped.every((place) => !place.pin)) {
    better.push({ text: 'Drop a pin for each place on the floor plan.', go: { view: 'plan', place: mapped[0]!.id } })
  }
  if (!home.contactPhone) {
    better.push({ text: 'Add a phone number, in case someone gets stuck.', go: { view: 'overview' } })
  }

  return {
    needed,
    better,
    shutoffsReady: SHUTOFFS.every((kind) =>
      home.places.some((place) => place.kind === kind && ['ready', 'absent'].includes(placeStatus(place).state))
    ),
  }
}

/** The one most useful thing to fix in a place that is on the map. */
function whatIsMissing(place: Place, photos: ReadonlySet<string>): string | null {
  if (place.where === '') return 'say where it is in one line'
  if (place.steps.length === 0) return 'add the photos that lead there'
  if (place.steps.some((step) => step.photoId && !photos.has(step.photoId))) {
    return 'a photo is not here yet. If you added it on another phone, open this home there. Otherwise choose it again'
  }
  const silent = place.steps.filter((step) => step.text === '').length
  if (silent > 0) return `${count(silent, 'photo has', 'photos have')} no words`
  const arrival = place.steps.at(-1)
  if (arrival?.photoId && !arrival.mark) return 'circle the exact spot on the last photo'
  return null
}

/** The next place that still needs work, going round the list from this one. */
export function nextPlace(home: Property, current: string): Place | null {
  const at = home.places.findIndex((place) => place.id === current)
  const rest = [...home.places.slice(at + 1), ...home.places.slice(0, Math.max(at, 0))]
  return rest.find((place) => ['empty', 'started'].includes(placeStatus(place).state)) ?? null
}
