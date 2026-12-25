import 'server-only'
import { cleanJpeg } from '../jpeg'
import { BODY_LIMITS, COUNT_LIMITS, PHOTO } from '../limits'
import type { Photo } from '../model'
import { getHome, type Owner } from './homes'
import { HttpError, readBytes } from './http'

export const PHOTO_SIZES = ['small', 'full'] as const
export type PhotoSize = (typeof PHOTO_SIZES)[number]

const prefix = (homeId: string) => `p/${homeId}/`
export const photoKey = (homeId: string, photoId: string, size: PhotoSize) => `${prefix(homeId)}${photoId}/${size}.jpg`

/**
 * Stores one photo: a small JPEG followed by a large one, `smallBytes` saying
 * where the first ends. Both are rebuilt without their metadata, so a photo's
 * GPS position never reaches storage. Sending it again is harmless.
 */
export async function savePhoto(
  env: CloudflareEnv,
  owner: Owner,
  photoId: string,
  details: { small: number; taken: number | null; added: number },
  request: Request
): Promise<Photo> {
  const home = await env.DB.prepare(
    `SELECT (SELECT count(*) FROM photos WHERE property_id = properties.id) AS total
     FROM properties WHERE id = ? AND manager_id = ?`
  )
    .bind(owner.homeId, owner.managerId)
    .first<{ total: number }>()
  if (!home) throw new HttpError('not_found')
  const existing = await findPhoto(env, owner, photoId)
  if (existing) return existing
  if (home.total >= COUNT_LIMITS.photosPerProperty) throw new HttpError('too_many')

  const bytes = await readBytes(request, BODY_LIMITS.photo)
  const small = cleanJpeg(bytes.subarray(0, details.small), PHOTO.small)
  const full = cleanJpeg(bytes.subarray(details.small))
  if (!small || !full) throw new HttpError('not_a_photo')

  const options = { httpMetadata: { contentType: 'image/jpeg' } }
  await Promise.all([
    env.PHOTOS.put(photoKey(owner.homeId, photoId, 'small'), small.bytes, options),
    env.PHOTOS.put(photoKey(owner.homeId, photoId, 'full'), full.bytes, options),
  ])
  await env.DB.prepare(
    `INSERT INTO photos (property_id, id, width, height, taken_at, created_at)
     SELECT id, ?3, ?4, ?5, ?6, ?7 FROM properties WHERE id = ?1 AND manager_id = ?2
     ON CONFLICT (property_id, id) DO NOTHING`
  )
    .bind(owner.homeId, owner.managerId, photoId, full.width, full.height, details.taken, details.added)
    .run()
  const saved = await findPhoto(env, owner, photoId)
  if (saved) return saved
  // The home was deleted while this was uploading: leave nothing behind.
  await removeFiles(env, owner.homeId, photoId)
  throw new HttpError('not_found')
}

const removeFiles = (env: CloudflareEnv, homeId: string, photoId: string) =>
  env.PHOTOS.delete(PHOTO_SIZES.map((size) => photoKey(homeId, photoId, size)))

/** A photo of this manager's own home, or null. */
export async function findPhoto(env: CloudflareEnv, owner: Owner, photoId: string): Promise<Photo | null> {
  return env.DB.prepare(
    `SELECT photos.id, width, height, taken_at AS takenAt FROM photos JOIN properties ON properties.id = property_id
     WHERE property_id = ? AND manager_id = ? AND photos.id = ?`
  )
    .bind(owner.homeId, owner.managerId, photoId)
    .first<Photo>()
}

/** Sends a stored photo. The caller has already checked that this person may see it. */
export async function sendPhoto(env: CloudflareEnv, homeId: string, photoId: string, size: PhotoSize, headers: HeadersInit): Promise<Response> {
  const object = await env.PHOTOS.get(photoKey(homeId, photoId, size))
  if (!object) throw new HttpError('not_found')
  return new Response(await object.arrayBuffer(), {
    headers: { 'Content-Type': 'image/jpeg', 'Content-Disposition': 'inline', ...headers },
  })
}

export function photoSize(name: string): PhotoSize | null {
  return PHOTO_SIZES.find((size) => name === `${size}.jpg`) ?? null
}

/** Deletes a photo that nothing on the map uses. */
export async function deletePhoto(env: CloudflareEnv, owner: Owner, photoId: string): Promise<void> {
  const home = await getHome(env.DB, owner)
  if (!home.photos.some((photo) => photo.id === photoId)) return
  const used =
    home.frontPhotoId === photoId ||
    home.floors.some((floor) => floor.photoId === photoId) ||
    home.places.some((place) => place.steps.some((step) => step.photoId === photoId))
  if (used) throw new HttpError('in_use')
  await removeFiles(env, owner.homeId, photoId)
  await env.DB.prepare('DELETE FROM photos WHERE property_id = ? AND id = ?').bind(owner.homeId, photoId).run()
}

/**
 * Deletes a home for good. The links go first, so nobody is sent to a half-empty
 * map; the row goes last, so if storage fails partway the manager can try again
 * and no photo is left behind without an owner.
 */
export async function deleteHome(env: CloudflareEnv, owner: Owner): Promise<void> {
  await getHome(env.DB, owner)
  await env.DB.prepare('DELETE FROM links WHERE property_id = ?').bind(owner.homeId).run()
  let cursor: string | undefined
  do {
    const page = await env.PHOTOS.list({ prefix: prefix(owner.homeId), cursor })
    if (page.objects.length > 0) await env.PHOTOS.delete(page.objects.map((object) => object.key))
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)
  await env.DB.prepare('DELETE FROM properties WHERE id = ? AND manager_id = ?').bind(owner.homeId, owner.managerId).run()
}
