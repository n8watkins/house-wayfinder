import 'server-only'
import { DEMO_TOKEN } from '../../demo/page'
import { JUNIPER_HOUSE } from '../../demo/juniper-house'
import { createHome } from './homes'
import { PHOTO_SIZES, photoKey } from './photos'

/**
 * Copies the made-up Juniper House into a manager's own homes, as if they had
 * mapped it themselves: a finished map to look around in, change and share.
 */
export async function addExampleHome(env: CloudflareEnv, managerId: string): Promise<string> {
  const { name, contactName, contactPhone, frontText, frontPhotoId, photos, floors, places } = JUNIPER_HOUSE
  const homeId = await createHome(env.DB, managerId, { id: crypto.randomUUID(), name, contactName, contactPhone, places: [] })
  // The example's ids are file names. Here every photo and floor gets one of its own.
  const ids = new Map([...photos, ...floors].map(({ id }) => [id, crypto.randomUUID()]))
  const idFor = (id: string) => ids.get(id)!

  await Promise.all(
    photos.flatMap(({ id }) =>
      PHOTO_SIZES.map(async (size) => {
        // `next dev` has no assets binding, but serves the same files itself.
        const picture = await (env.ASSETS ?? globalThis).fetch(new URL(`/s/${DEMO_TOKEN}/p/${id}/${size}.jpg`, env.PUBLIC_URL))
        if (!picture.ok) throw new Error(`The example photo ${id} is missing`)
        await env.PHOTOS.put(photoKey(homeId, idFor(id), size), await picture.arrayBuffer(), {
          httpMetadata: { contentType: 'image/jpeg' },
        })
      })
    )
  )

  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare('UPDATE properties SET front_text = ?, front_photo_id = ? WHERE id = ?').bind(
      frontText, frontPhotoId && idFor(frontPhotoId), homeId
    ),
    ...photos.map(({ id, width, height }, i) =>
      env.DB.prepare('INSERT INTO photos (property_id, id, width, height, created_at) VALUES (?, ?, ?, ?, ?)').bind(
        homeId, idFor(id), width, height, now + i
      )
    ),
    ...floors.map((floor, i) =>
      env.DB.prepare('INSERT INTO floors (property_id, id, name, photo_id, created_at) VALUES (?, ?, ?, ?, ?)').bind(
        homeId, idFor(floor.id), floor.name, idFor(floor.photoId), now + i
      )
    ),
    ...places.map((place, i) => {
      const steps = place.steps.map((step) => ({ ...step, id: crypto.randomUUID(), photoId: step.photoId && idFor(step.photoId) }))
      return env.DB.prepare(
        `INSERT INTO places (property_id, id, kind, label, where_text, notes, steps, floor_id, x, y, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)`
      ).bind(
        homeId, crypto.randomUUID(), place.kind, place.label, place.where, place.notes, JSON.stringify(steps),
        place.pin && idFor(place.pin.floorId), place.pin?.x ?? null, place.pin?.y ?? null, now + i
      )
    }),
  ])
  return homeId
}
