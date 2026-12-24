import type { Place, Property, Step } from './model'

/** What each photo is used for, to show under it in the photo tray. */
export function photoUses(home: Property): Map<string, string[]> {
  const uses = new Map<string, string[]>()
  const add = (photoId: string | null, use: string) => {
    if (!photoId) return
    const known = uses.get(photoId) ?? []
    if (!known.includes(use)) uses.set(photoId, [...known, use])
  }
  add(home.frontPhotoId, 'Front door')
  for (const floor of home.floors) add(floor.photoId, `Plan: ${floor.name}`)
  for (const place of home.places) for (const step of place.steps) add(step.photoId, place.label)
  return uses
}

/**
 * Makes one step from each photo, in the order they were tapped. The words on a
 * photo say how to get to the next one, so when another route already goes from
 * this photo to the same next photo, its words and ring still hold and come
 * along. Otherwise the step starts empty: no directions beat wrong ones.
 */
export function stepsFromPhotos(home: Property, photoIds: string[]): Step[] {
  return photoIds.map((photoId, i) => {
    const next = photoIds[i + 1]
    const known = next === undefined ? undefined : findStep(home, photoId, next)
    return { id: crypto.randomUUID(), photoId, text: known?.text ?? '', mark: known?.mark ?? null }
  })
}

function findStep(home: Property, photoId: string, next: string): Step | undefined {
  for (const { steps } of home.places) {
    const found = steps.find((step, i) => step.photoId === photoId && step.text !== '' && steps[i + 1]?.photoId === next)
    if (found) return found
  }
}

/** Words written for this photo in other routes: offered, never filled in, because this route may turn elsewhere. */
export function earlierWords(home: Property, place: Place, photoId: string | null): string[] {
  if (!photoId) return []
  const others = home.places.filter((other) => other.id !== place.id).flatMap((other) => other.steps)
  return [...new Set(others.filter((step) => step.photoId === photoId && step.text !== '').map((step) => step.text))].slice(0, 2)
}
