'use client'

import { Confirm } from '@/components/Confirm'
import { Field, notEmpty } from '@/components/Field'
import { Sign } from '@/components/Icon'
import { useInBrowser } from '@/components/LocalTime'
import { placeKey } from '@/lib/client/home-store'
import { aboutPlace, KIND_INFO, KINDS, mentionsAlarm } from '@/lib/kinds'
import { TEXT_LIMITS } from '@/lib/limits'
import type { Place } from '@/lib/model'
import { nextPlace } from '@/lib/readiness'
import { linesThere } from '@/lib/safety'
import { Choice } from './Choice'
import { Go, useEditor } from './context'
import { isHeldBack } from './holding'
import { Steps } from './Steps'

/** One place: where it is in a line, the way there, and what to do on arrival. */
export function PlaceEditor({ place }: { place: Place }) {
  const { home, store, go } = useEditor()
  const inBrowser = useInBrowser()
  const info = KIND_INFO[place.kind]
  const about = aboutPlace(place)
  const next = nextPlace(home, place.id)
  const isStarted = place.absent || place.steps.length > 0
  const floor = home.floors.find(({ id }) => id === place.pin?.floorId)
  const advice = linesThere(place.kind, [place.notes])

  return (
    <>
      <h1 id="view-title" tabIndex={-1} className="place-title">
        <Sign kind={place.kind} />
        {place.label}
      </h1>

      <Choice about={placeKey(place.id)} what="This place" />

      {place.kind === 'alarm' && (
        <p className="warning">
          Show where the keypad is, never the code. This place stays off every link unless you choose to include it.
          {place.label !== info.label && (
            <>
              {' '}
              Not the alarm?{' '}
              <button type="button" className="text" onClick={() => store.changePlace(place.id, { kind: 'other' })}>
                Show it on every link
              </button>
            </>
          )}
        </p>
      )}

      {place.kind !== 'alarm' && mentionsAlarm(place.label) && (
        <p className="warning">
          Is this the alarm? Every link shows this place.{' '}
          <button type="button" className="text" onClick={() => store.changePlace(place.id, { kind: 'alarm' })}>
            Keep it off links
          </button>
        </p>
      )}

      {place.kind === 'gas' && (
        <label className="tick" inert={!inBrowser}>
          <input type="checkbox" checked={place.absent} onChange={({ target }) => !isHeldBack() && store.changePlace(place.id, { absent: target.checked })} />
          This home has no gas
        </label>
      )}

      {place.absent ? (
        <p>Links will say “No gas in this home”. Only tick this if you are sure: if you just can’t find it, leave it unmapped.</p>
      ) : (
        <>
          <Field
            label="Where is it, in one line?"
            hint="This is the first thing they read."
            value={place.where}
            onChange={(where) => store.changePlace(place.id, { where })}
            about={about}
            maxLength={TEXT_LIMITS.where}
            example={info.whereExample}
          />
          <Steps place={place} />
          <section>
            <Field
              label="What should they do there?"
              hint={info.notesHint}
              lines
              value={place.notes}
              onChange={(notes) => store.changePlace(place.id, { notes })}
              about={about}
              maxLength={TEXT_LIMITS.notes}
              example={info.notesExample}
            />
            {advice.length > 0 && <p className="hint">Links add this below it: “{advice.join(' ')}”</p>}
            <p className="warning">
              Never write alarm, door, gate or lockbox codes here, or where a key is hidden. Anyone with the link could read it. Say those by phone
              instead.
            </p>
          </section>
          <p>
            {floor ? `It has a pin on the plan “${floor.name}”. ` : 'No pin on a floor plan yet. That is a backup for the photos, so it can wait. '}
            <Go to={{ view: 'plan', place: place.id }}>{floor ? 'Move the pin' : 'Drop a pin'}</Go>
          </p>
        </>
      )}

      <div className={isStarted ? 'finish stays' : 'finish'}>
        {next ? (
          <Go to={{ view: 'place', id: next.id }} className={isStarted ? 'button primary' : 'button'}>
            {isStarted ? 'Next' : 'Skip for now'}: {next.label}
          </Go>
        ) : (
          <Go to={{ view: 'share' }} className={isStarted ? 'button primary' : 'button'}>
            Check and share
          </Go>
        )}
      </div>

      <details>
        <summary>Rename, change or delete this place</summary>
        <Field
          label="Name on the map"
          value={place.label}
          onChange={(label) => store.changePlace(place.id, { label })}
          check={notEmpty('It needs a name.')}
          maxLength={TEXT_LIMITS.label}
        />
        <fieldset>
          <legend>What is it?</legend>
          <p className="hint">Water, gas and electrical come first on every link. An alarm stays off links unless you include it.</p>
          <div className="choices">
            {KINDS.map((kind) => (
              <label key={kind}>
                <input type="radio" name="kind" checked={place.kind === kind} onChange={() => store.changePlace(place.id, { kind, absent: false })} />
                <span>{KIND_INFO[kind].name}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Confirm
          label="Delete this place"
          question={`Delete ${place.label} and its directions? The photos stay with this home.`}
          yes="Delete it"
          no="Keep it"
          onYes={async () => {
            await store.deletePlace(place.id)
            go({ view: 'overview' })
          }}
        />
      </details>
    </>
  )
}
