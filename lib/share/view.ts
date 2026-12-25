import { mentionsAlarm, SHUTOFFS, type Kind, type Shutoff } from '../kinds'
import { DEFAULT_FRONT_TEXT, isMapped, type Photo, type Place, type Point, type Property } from '../model'

/**
 * What one share link shows. Built from the property and then handed to the
 * renderer, which sees nothing else: if a place is left out here, no trace of
 * it (its photos, its floor plan, a gap in the numbering) can reach the page.
 */
export interface ShareStep {
  text: string
  photo: Photo | null
  mark: Point | null
}

export interface SharePlace {
  /** The place's address on the page: "water", "water-2", "place-1". */
  key: string
  kind: Kind
  label: string
  where: string
  /** From the front door to the place. Empty when nobody has mapped a route. */
  steps: ShareStep[]
  notes: string[]
  plan: { floor: string; photo: Photo; at: Point } | null
}

export interface ShareView {
  name: string
  contact: { name: string; phone: string } | null
  shutoffs: { kind: Shutoff; state: 'mapped' | 'missing' | 'absent'; places: SharePlace[] }[]
  others: SharePlace[]
}

export function buildShareView(property: Property, { includeAlarm }: { includeAlarm: boolean }): ShareView {
  const photos = new Map(property.photos.map((photo) => [photo.id, photo]))
  const floors = new Map(property.floors.map((floor) => [floor.id, floor]))
  const included = property.places.filter((place) => isMapped(place) && (includeAlarm || place.kind !== 'alarm'))

  const frontDoor: ShareStep = {
    text: property.frontText || DEFAULT_FRONT_TEXT,
    photo: (property.frontPhotoId && photos.get(property.frontPhotoId)) || null,
    mark: null,
  }

  const toShare = (place: Place, key: string): SharePlace => {
    const steps = place.steps
      .map((step) => {
        const photo = (step.photoId && photos.get(step.photoId)) || null
        return { text: step.text, photo, mark: photo ? step.mark : null }
      })
      .filter((step) => step.text !== '' || step.photo !== null)
    const floor = place.pin && floors.get(place.pin.floorId)
    const planPhoto = floor && photos.get(floor.photoId)
    return {
      key,
      kind: place.kind,
      label: place.label,
      where: place.where,
      steps: steps.length > 0 ? [frontDoor, ...steps] : [],
      notes: place.notes.split('\n').map((line) => line.trim()).filter(Boolean),
      plan: place.pin && floor && planPhoto ? { floor: floor.name, photo: planPhoto, at: { x: place.pin.x, y: place.pin.y } } : null,
    }
  }

  return {
    name: property.name,
    contact: property.contactPhone ? { name: property.contactName, phone: property.contactPhone } : null,
    shutoffs: SHUTOFFS.map((kind) => {
      const places = included
        .filter((place) => place.kind === kind)
        .map((place, i) => toShare(place, i === 0 ? kind : `${kind}-${i + 1}`))
      const absent = property.places.some((place) => place.kind === kind && place.absent)
      return { kind, state: places.length > 0 ? 'mapped' : absent ? 'absent' : 'missing', places }
    }),
    others: included
      .filter((place) => !(SHUTOFFS as readonly string[]).includes(place.kind))
      .map((place, i) => toShare(place, `place-${i + 1}`)),
  }
}

export function allPlaces(view: ShareView): SharePlace[] {
  return [...view.shutoffs.flatMap((shutoff) => shutoff.places), ...view.others]
}

/** The photos a link may show: the front door, its places' steps, and their floor plans. Nothing else is served. */
export function sharedPhotoIds(view: ShareView): Set<string> {
  const ids = new Set<string>()
  for (const place of allPlaces(view)) {
    for (const step of place.steps) if (step.photo) ids.add(step.photo.id)
    if (place.plan) ids.add(place.plan.photo.id)
  }
  return ids
}

/**
 * What to save on the phone, most useful first: a small copy of each route
 * photo (the place itself, then the way there) and the floor plans, at full
 * size because their labels must be readable. With those, `needed` of them,
 * the map works offline. The large route photos follow.
 */
export function saveOrder(view: ShareView): { tasks: string[]; needed: number } {
  const needed = new Set<string>()
  const plans = new Set<string>()
  const large = new Set<string>()
  for (const place of allPlaces(view)) {
    const ids = place.steps.flatMap((step) => (step.photo ? [step.photo.id] : []))
    const target = ids.at(-1)
    for (const id of target ? [target, ...ids.slice(0, -1)] : ids) {
      needed.add(`${id}/small`)
      large.add(`${id}/full`)
    }
    if (place.plan) plans.add(`${place.plan.photo.id}/full`)
  }
  for (const task of plans) needed.add(task)
  return { tasks: [...new Set([...needed, ...large])], needed: needed.size }
}

/** A key that opens a door: not the kind that turns a valve, and not a "key pad". */
const mentionsKey = (text: string) =>
  /\bkeys?\b(?![ -]?pad)/i.test(text.replace(/\b(?:water|meter|curb|gas|valve|stop|hex|allen|bleed|radiator) keys?\b/gi, ''))

/** Lines on a link that may give away more than where things are: that there is an alarm, or where a key is. */
export function tellingLines(property: Property, options: { includeAlarm: boolean }): { line: string; about: string }[] {
  const view = buildShareView(property, options)
  const lines = [property.name, property.contactName, ...allPlaces(view).flatMap((place) => [
    place.label, place.where, ...place.notes, ...place.steps.map((step) => step.text), place.plan?.floor ?? '',
  ])]
  return [...new Set(lines)].flatMap((line) => {
    const about = [!options.includeAlarm && mentionsAlarm(line) && 'an alarm', mentionsKey(line) && 'a key'].filter(Boolean)
    return about.length > 0 ? [{ line, about: about.join(' and ') }] : []
  })
}
