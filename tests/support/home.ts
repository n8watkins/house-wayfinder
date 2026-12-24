import type { Place, Property } from '@/lib/model'

/** A place with nothing in it yet, plus whatever a test needs. */
export function aPlace(values: Partial<Place> & Pick<Place, 'id' | 'kind'>): Place {
  return { label: values.id, absent: false, where: '', notes: '', steps: [], pin: null, rev: 1, ...values }
}

export function aHome(values: Partial<Property> = {}): Property {
  return {
    id: 'home', name: 'Test house', contactName: '', contactPhone: '', frontText: '', frontPhotoId: null,
    photos: [], floors: [], places: [], ...values,
  }
}

export const aPhoto = (id: string) => ({ id, width: 1280, height: 960, takenAt: null })
export const aStep = (photoId: string | null, text = '') => ({ id: `${photoId}-step`, text, photoId, mark: null })
