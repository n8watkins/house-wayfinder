'use client'

import { useState } from 'react'
import { Confirm } from '@/components/Confirm'
import { Field, notEmpty } from '@/components/Field'
import { Markable, moved } from '@/components/Markable'
import { Flag } from '@/components/Marks'
import { floorKey } from '@/lib/client/home-store'
import { rotatePhoto } from '@/lib/client/image'
import { COUNT_LIMITS, TEXT_LIMITS } from '@/lib/limits'
import type { Floor, Place } from '@/lib/model'
import { Choice } from './Choice'
import { Go, useEditor } from './context'
import { isHeldBack } from './holding'
import { PhotoTray } from './PhotoTray'
import { Picture } from './Picture'

const OUTSIDE = 'Outside'
const FLOOR_NAMES = ['Main floor', 'Basement', 'Upper floor', 'Garage', OUTSIDE]
/** A screenshot, and no search box for an address: maps may not be stored by an app that fetches them itself. */
const HOW_OUTSIDE =
  'Find the home in a satellite map, zoom in until the house and yard fill the screen, and take a screenshot. Keep the credit line at the edge. A drone photo works too.'
const NUDGES = [
  { name: 'up', x: 0, y: -1 },
  { name: 'left', x: -1, y: 0 },
  { name: 'right', x: 1, y: 0 },
  { name: 'down', x: 0, y: 1 },
] as const

/** The home from above, outside and floor by floor, and the pins on it: the first thing a link shows. */
export function PlanEditor({ start }: { start: string | null }) {
  const { home, store } = useEditor()
  const places = home.places.filter((place) => !place.absent)
  const [placeId, setPlaceId] = useState(start ?? places.find((place) => !place.pin)?.id ?? places[0]?.id)
  const place = places.find(({ id }) => id === placeId)
  const [floorId, setFloorId] = useState(place?.pin?.floorId ?? home.floors[0]?.id)
  const [adding, setAdding] = useState<'outside' | 'floor' | null>(null)

  const floor = home.floors.find(({ id }) => id === floorId) ?? home.floors[0]
  const photo = home.photos.find(({ id }) => id === floor?.photoId)
  const pin = place?.pin && place.pin.floorId === floor?.id ? place.pin : null
  const elsewhere = !pin && home.floors.find(({ id }) => id === place?.pin?.floorId)
  const hasOutside = home.floors.some(({ name }) => name === OUTSIDE)
  const next = places.find((other) => !other.pin && other.id !== placeId)

  /** The name of this floor may be in its box only. */
  const showFloor = (id: string): boolean => {
    if (id !== floor?.id && isHeldBack()) return false
    setFloorId(id)
    return true
  }
  const choosePlace = (id: string) => {
    const on = home.floors.find((known) => known.id === places.find((other) => other.id === id)?.pin?.floorId)
    if (!on || showFloor(on.id)) setPlaceId(id)
  }

  /** The button that was pressed is gone, so the keyboard goes on from the plan. */
  const toPlan = () => document.querySelector<HTMLElement>('.markable')?.focus({ preventScroll: true })

  const addFloor = ([photoId]: string[]) => {
    if (!photoId) return
    const isFree = (known: string) => !home.floors.some((other) => other.name === known)
    const name = adding === 'outside' ? OUTSIDE : (FLOOR_NAMES.find((known) => known !== OUTSIDE && isFree(known)) ?? 'Another floor')
    setFloorId(store.addFloor(name, photoId))
    // A place that has its pin already stays where it is.
    const unpinned = place?.pin && places.find((other) => !other.pin)
    if (unpinned) setPlaceId(unpinned.id)
  }

  return (
    <>
      <h1 id="view-title" tabIndex={-1}>
        The map
      </h1>

      {!floor && (
        <>
          <p>This is what people see first: the home from above, with a pin for each place.</p>
          <p>
            <b>Outside:</b> a satellite picture of the house and yard. {HOW_OUTSIDE}
          </p>
          <p>
            <b>Each floor:</b> a floor plan, or a drawing on paper with the outside walls, the stairs and the front door. Rough is fine. Take a photo
            of it, or a screenshot if it is a PDF.
          </p>
          <p className="warning">
            Anyone with a link sees all of it. No address and no codes on it, and don’t mark the alarm: drop a pin for that instead.
          </p>
        </>
      )}

      {home.floors.length > 0 && (
        <div className="tabs" role="group" aria-label="Floor">
          {home.floors.map((other) => (
            <button type="button" key={other.id} aria-pressed={other.id === floor?.id} onClick={() => showFloor(other.id)}>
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
                <b>
                  {pin
                    ? `${place.label} is on the map.`
                    : elsewhere
                      ? `${place.label} has its pin on ${elsewhere.name}.`
                      : `Tap where the ${place.label.toLowerCase()} is.`}
                </b>{' '}
                {pin && 'Tap again to move it.'}
                {elsewhere && 'Tap to move it here.'}
              </p>
            ) : (
              <p>Add a place first, then drop its pin here.</p>
            )}
            {(pin || elsewhere) && next && (
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  choosePlace(next.id)
                  toPlan()
                }}
              >
                Next: {next.label}
              </button>
            )}
          </div>
          <Markable
            photo={photo}
            picture={<Picture photo={photo} size="full" />}
            label={`Map of ${floor.name}. ${place ? `Tap where the ${place.label.toLowerCase()} is, or use the arrow keys.` : ''}`}
            name="Pin"
            mark={pin}
            onMark={(at) => place && store.changePlace(place.id, { pin: { ...at, floorId: floor.id } })}
          >
            {places.map(
              (other) =>
                other.pin?.floorId === floor.id && (
                  <Flag key={other.id} photo={photo} at={other.pin} kind={other.kind} chosen={other.id === placeId} />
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
              <button
                type="button"
                onClick={() => {
                  store.changePlace(place.id, { pin: null })
                  toPlan()
                }}
              >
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
        </>
      )}
      {floor && !photo && (
        <p>
          This picture is not here yet. If you added it on another phone, open this home there while it has signal. Otherwise remove it and add it
          again.
        </p>
      )}
      {floor && (
        <>
          <Choice about={floorKey(floor.id)} what="This picture" />
          <FloorDetails key={floor.id} floor={floor} canTurn={photo !== undefined} />
        </>
      )}

      {home.floors.length < COUNT_LIMITS.floorsPerProperty && (
        <div className="buttons">
          {!hasOutside && (
            <button type="button" className={floor ? 'button' : 'button primary'} onClick={() => !isHeldBack() && setAdding('outside')}>
              Add the outside
            </button>
          )}
          <button type="button" className="button" onClick={() => !isHeldBack() && setAdding('floor')}>
            {home.floors.some(({ name }) => name !== OUTSIDE) ? 'Add another floor' : 'Add a floor'}
          </button>
        </div>
      )}
      {/* Always in view once there is a pin: the button for the next one is at the top, and this may have been the last. */}
      {home.floors.length > 0 && (
        <div className={places.some((other) => other.pin) ? 'finish stays' : 'finish'}>
          <Go to={{ view: 'overview' }} className="button">
            Done
          </Go>
        </div>
      )}
      {adding && (
        <PhotoTray
          title={adding === 'outside' ? 'Which picture shows the outside?' : 'Which photo is the plan?'}
          hint={
            adding === 'outside'
              ? `${HOW_OUTSIDE} Leave out the address: anyone with a link sees all of it.`
              : 'Tap the photo of the sketch or plan. If it is a PDF, take a screenshot of it. No codes on it, and no alarm: anyone with a link sees all of it.'
          }
          addLabel="Choose the picture"
          onUse={addFloor}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  )
}

function FloorDetails({ floor, canTurn }: { floor: Floor; canTurn: boolean }) {
  const { home, store } = useEditor()
  const [turning, setTurning] = useState<'idle' | 'busy' | 'failed'>('idle')
  const pinned = (places: Place[]) => places.filter((place) => place.pin?.floorId === floor.id)
  // A home that turned out to have no gas can still have a pin for it, which nobody sees.
  const countPins = (places: Place[]) => pinned(places).filter((place) => !place.absent).length
  const pins = countPins(home.places)

  const rename = (name: string) => store.changeFloor(floor.id, { name })
  /** Goes up with every quick name, which takes the place of whatever is in the box. */
  const [named, setNamed] = useState(0)

  const rotate = async () => {
    setTurning('busy')
    try {
      const turned = await rotatePhoto(await store.photoFile(floor.photoId))
      const { places } = store.getState().home
      // A pin that was dropped in the meantime is for the picture as it was.
      if (countPins(places) === 0) {
        store.changeFloor(floor.id, { photoId: await store.addPhoto(turned) })
        for (const { id } of pinned(places)) store.changePlace(id, { pin: null })
      }
      setTurning('idle')
    } catch {
      setTurning('failed')
    }
  }

  return (
    <details open={pins === 0}>
      <summary>Name, turn or remove this picture</summary>
      <Field key={named} label="Which floor is this?" value={floor.name} onChange={rename} check={notEmpty('It needs a name.')} maxLength={TEXT_LIMITS.floorName} />
      <div className="phrases" role="group" aria-label="Common names">
        {FLOOR_NAMES.map((name) => (
          <button type="button" key={name} aria-pressed={floor.name === name} onClick={() => { rename(name); setNamed(named + 1) }}>
            {name}
          </button>
        ))}
      </div>
      {canTurn && pins === 0 && (
        <div className="buttons">
          <button type="button" className="button" disabled={turning === 'busy'} onClick={() => void rotate()}>
            Turn it sideways
          </button>
        </div>
      )}
      {canTurn && pins > 0 && <p className="hint">To turn the picture, remove its pins first.</p>}
      {turning === 'failed' && (
        <p className="error" role="alert">
          The picture could not be turned. Try again when you have signal.
        </p>
      )}
      <Confirm
        label="Remove this picture"
        question={`Remove the picture of ${floor.name}${pins > 0 ? ` and its ${pins === 1 ? 'pin' : `${pins} pins`}` : ''}? The places and their directions stay.`}
        yes="Remove it"
        no="Keep it"
        onYes={() => store.deleteFloor(floor.id)}
      />
    </details>
  )
}
