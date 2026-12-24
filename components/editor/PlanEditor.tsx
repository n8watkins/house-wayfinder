'use client'

import { useState } from 'react'
import { Confirm } from '@/components/Confirm'
import { Field, notEmpty } from '@/components/Field'
import { Markable, moved } from '@/components/Markable'
import { Flag } from '@/components/Marks'
import { rotatePhoto } from '@/lib/client/image'
import { COUNT_LIMITS, TEXT_LIMITS } from '@/lib/limits'
import type { Floor } from '@/lib/model'
import { useEditor } from './context'
import { PhotoTray } from './PhotoTray'

const FLOOR_NAMES = ['Main floor', 'Basement', 'Upper floor', 'Garage', 'Outside']
const NUDGES = [
  { name: 'up', x: 0, y: -1 },
  { name: 'left', x: -1, y: 0 },
  { name: 'right', x: 1, y: 0 },
  { name: 'down', x: 0, y: 1 },
] as const

/** Floor plans and the pins on them: a second way to find a place, behind the photo route. */
export function PlanEditor({ start }: { start: string | null }) {
  const { home, store, problems } = useEditor()
  const places = home.places.filter((place) => !place.absent)
  const [placeId, setPlaceId] = useState(start ?? places.find((place) => !place.pin)?.id ?? places[0]?.id)
  const place = places.find(({ id }) => id === placeId)
  const [floorId, setFloorId] = useState(place?.pin?.floorId ?? home.floors[0]?.id)
  const [adding, setAdding] = useState(false)

  const floor = home.floors.find(({ id }) => id === floorId) ?? home.floors[0]
  const photo = home.photos.find(({ id }) => id === floor?.photoId)
  const pin = place?.pin && place.pin.floorId === floor?.id ? place.pin : null
  const next = places.find((other) => !other.pin && other.id !== placeId)
  const problem = floor && problems[`floor:${floor.id}`]

  const choosePlace = (id: string) => {
    setPlaceId(id)
    const on = places.find((other) => other.id === id)?.pin?.floorId
    if (on) setFloorId(on)
  }

  const addFloor = ([photoId]: string[]) => {
    if (!photoId) return
    const name = FLOOR_NAMES.find((known) => !home.floors.some((other) => other.name === known)) ?? 'Another floor'
    const id = crypto.randomUUID()
    store.putFloor({ id, name, photoId })
    setFloorId(id)
  }

  return (
    <>
      <h1 id="view-title" tabIndex={-1}>
        Floor plans
      </h1>

      {!floor && (
        <>
          <p>
            A plan is a backup for the photo route, so you can skip it. No plan? Draw each floor on its own sheet of paper: the outside walls, the
            stairs and the front door. Rough is fine. Then take a photo of it. If you have a PDF, take a screenshot of it.
          </p>
          <p className="warning">
            Everything on the drawing can be seen by anyone with a link. Don’t write codes on it, and don’t mark the alarm: drop a pin for that instead.
          </p>
        </>
      )}

      {home.floors.length > 0 && (
        <div className="tabs" role="group" aria-label="Floor">
          {home.floors.map((other) => (
            <button type="button" key={other.id} aria-pressed={other.id === floor?.id} onClick={() => setFloorId(other.id)}>
              {other.name}
            </button>
          ))}
        </div>
      )}

      {floor && photo && (
        <>
          <div className="pinning">
            {place ? (
              <p>
                <b>{pin ? `${place.label} is on the plan.` : `Tap where the ${place.label.toLowerCase()} is.`}</b>{' '}
                {pin && 'Tap again to move it.'}
              </p>
            ) : (
              <p>Add a place first, then drop its pin here.</p>
            )}
            {pin && next && (
              <button type="button" className="button primary" onClick={() => choosePlace(next.id)}>
                Next: {next.label}
              </button>
            )}
          </div>
          <Markable
            photo={photo}
            src={store.photoUrl(photo.id, 'full')}
            label={`Plan of ${floor.name}. ${place ? `Tap where the ${place.label.toLowerCase()} is, or use the arrow keys.` : ''}`}
            name="Pin"
            mark={pin}
            onMark={(at) => place && store.changePlace(place.id, { pin: { ...at, floorId: floor.id } })}
          >
            {places.map(
              (other) =>
                other.pin?.floorId === floor.id && (
                  <Flag key={other.id} photo={photo} at={other.pin} kind={other.kind} faint={other.id !== placeId} />
                )
            )}
          </Markable>
          {place && pin && (
            <div className="tools" role="group" aria-label={`Move the pin for ${place.label}`}>
              {NUDGES.map(({ name, x, y }) => (
                <button
                  type="button"
                  key={name}
                  aria-label={`Move the pin ${name}`}
                  onClick={() => store.changePlace(place.id, { pin: { ...moved(pin, x * 0.01, y * 0.01), floorId: floor.id } })}
                >
                  {name[0]!.toUpperCase() + name.slice(1)}
                </button>
              ))}
              <button type="button" onClick={() => store.changePlace(place.id, { pin: null })}>
                Remove pin
              </button>
            </div>
          )}
          <div className="tabs places" role="group" aria-label="Which place to pin">
            {places.map((other) => (
              <button type="button" key={other.id} aria-pressed={other.id === placeId} onClick={() => choosePlace(other.id)}>
                {other.label}
                {other.pin && <span className="unseen"> (has a pin)</span>}
                {other.pin && <i aria-hidden="true" className="done" />}
              </button>
            ))}
          </div>
          {problem && (
            <p className="error" role="alert">
              {problem.message}
            </p>
          )}
          <FloorDetails key={floor.id} floor={floor} />
        </>
      )}

      {home.floors.length < COUNT_LIMITS.floorsPerProperty && (
        <div className="buttons">
          <button type="button" className={floor ? 'button' : 'button primary'} onClick={() => setAdding(true)}>
            {floor ? 'Add another floor' : 'Add a floor'}
          </button>
        </div>
      )}
      {adding && (
        <PhotoTray title="Which photo is the plan?" hint="Tap the photo of the sketch or plan." onUse={addFloor} onClose={() => setAdding(false)} />
      )}
    </>
  )
}

function FloorDetails({ floor }: { floor: Floor }) {
  const { home, store } = useEditor()
  const [turning, setTurning] = useState<'idle' | 'busy' | 'failed'>('idle')
  const pins = home.places.filter((place) => place.pin?.floorId === floor.id).length

  const rename = (name: string) => store.putFloor({ ...floor, name })

  const rotate = async () => {
    setTurning('busy')
    try {
      const picture = await (await fetch(store.photoUrl(floor.photoId, 'full'))).blob()
      store.putFloor({ ...floor, photoId: await store.addPhoto(await rotatePhoto(picture)) })
      setTurning('idle')
    } catch {
      setTurning('failed')
    }
  }

  return (
    <details open={pins === 0}>
      <summary>Name, turn or remove this plan</summary>
      <Field label="Which floor is this?" value={floor.name} onChange={rename} check={notEmpty('It needs a name.')} maxLength={TEXT_LIMITS.floorName} />
      <div className="phrases" role="group" aria-label="Common names">
        {FLOOR_NAMES.map((name) => (
          <button type="button" key={name} aria-pressed={floor.name === name} onClick={() => rename(name)}>
            {name}
          </button>
        ))}
      </div>
      {pins === 0 ? (
        <div className="buttons">
          <button type="button" className="button" disabled={turning === 'busy'} onClick={() => void rotate()}>
            Turn it sideways
          </button>
        </div>
      ) : (
        <p className="hint">To turn the picture, remove its pins first.</p>
      )}
      {turning === 'failed' && (
        <p className="error" role="alert">
          The picture could not be turned. Try again when you have signal.
        </p>
      )}
      <Confirm
        label="Remove this plan"
        question={`Remove the plan of ${floor.name}${pins > 0 ? ` and its ${pins === 1 ? 'pin' : `${pins} pins`}` : ''}? The places and their directions stay.`}
        yes="Remove it"
        no="Keep it"
        onYes={() => store.deleteFloor(floor.id)}
      />
    </details>
  )
}
