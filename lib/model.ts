import type { Kind } from './kinds'

/**
 * The shapes that travel between the database, the API and the editor.
 * Positions on photos and plans are fractions of the image, 0 to 1.
 */
export interface Point {
  x: number
  y: number
}

export interface Photo {
  id: string
  width: number
  height: number
  takenAt: number | null
}

export interface Step {
  /** Made in the browser: it stays the same step while its words change or it moves. */
  id: string
  text: string
  photoId: string | null
  mark: Point | null
}

export interface Place {
  id: string
  kind: Kind
  label: string
  /** "This home has no gas" */
  absent: boolean
  where: string
  notes: string
  steps: Step[]
  /** The pin on a floor plan. */
  pin: (Point & { floorId: string }) | null
  rev: number
}

export interface Floor {
  id: string
  name: string
  photoId: string
}

export interface Property {
  id: string
  name: string
  contactName: string
  contactPhone: string
  frontText: string
  frontPhotoId: string | null
  photos: Photo[]
  floors: Floor[]
  places: Place[]
}

/** What a manager says about the home as a whole. Each detail is saved on its own. */
export type HomeDetails = Pick<Property, 'name' | 'contactName' | 'contactPhone' | 'frontText' | 'frontPhotoId'>
export type HomeDetail = keyof HomeDetails

export interface ShareLink {
  id: string
  label: string
  includeAlarm: boolean
  createdAt: number
  expiresAt: number
  revokedAt: number | null
  lastOpenedAt: number | null
  /** The full address, or null if LINK_SECRET changed since the link was made. */
  url: string | null
}

/** Where every route starts when the manager wrote nothing. */
export const DEFAULT_FRONT_TEXT = 'Start at the front door.'

/** The plan a place has its pin on. None if that plan was removed, or its picture has not arrived. */
export function planOf({ pin }: Pick<Place, 'pin'>, { floors, photos }: Pick<Property, 'floors' | 'photos'>): { floor: Floor; photo: Photo } | null {
  const floor = pin && floors.find(({ id }) => id === pin.floorId)
  const photo = floor && photos.find(({ id }) => id === floor.photoId)
  return floor && photo ? { floor, photo } : null
}

/** Whether a share page can send someone to this place, with what has arrived so far. */
export function isMapped(place: Place, home: Pick<Property, 'floors' | 'photos'>): boolean {
  if (place.absent) return false
  const leads = ({ text, photoId }: Step) => text.trim() !== '' || home.photos.some(({ id }) => id === photoId)
  return place.where.trim() !== '' || place.steps.some(leads) || planOf(place, home) !== null
}
