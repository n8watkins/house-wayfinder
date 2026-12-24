'use client'

import { Confirm } from '@/components/Confirm'
import { Field, noCodes, notEmpty } from '@/components/Field'
import { Sign } from '@/components/Icon'
import { useInBrowser } from '@/components/LocalTime'
import { KIND_INFO } from '@/lib/kinds'
import { TEXT_LIMITS } from '@/lib/limits'
import type { Place } from '@/lib/model'
import { nextPlace } from '@/lib/readiness'
import { Go, useEditor } from './context'
import { Steps } from './Steps'

/** One place: where it is in a line, the way there, and what to do on arrival. */
export function PlaceEditor({ place }: { place: Place }) {
  const { home, store, problems, go } = useEditor()
  const inBrowser = useInBrowser()
  const info = KIND_INFO[place.kind]
  const check = noCodes(`${info.name} ${place.label}`)
  const problem = problems[place.id]
  const next = nextPlace(home, place.id)
  const floor = home.floors.find(({ id }) => id === place.pin?.floorId)

  return (
    <>
      <h1 id="view-title" tabIndex={-1} className="place-title">
        <Sign kind={place.kind} />
        {place.label}
      </h1>

      {problem && problem.theirs === undefined && (
        <p className="error" role="alert">
          {problem.message}
        </p>
      )}
      {problem && problem.theirs !== undefined && (
        <div className="confirm" role="alert">
          <p>
            {problem.theirs ? 'This place was changed somewhere else, so there are two versions.' : 'This place was deleted somewhere else.'} Your
            changes are kept on this device until you choose.
          </p>
          <div className="buttons">
            <button type="button" className="button primary" onClick={() => store.settle(place.id, 'mine')}>
              Keep mine
            </button>
            <button type="button" className="button" onClick={() => store.settle(place.id, 'theirs')}>
              {problem.theirs ? 'Use the other version' : 'Delete it here too'}
            </button>
          </div>
        </div>
      )}

      {place.kind === 'alarm' && (
        <p className="warning">
          Show where the keypad is, never the code. This place stays off every link unless you choose to include it.
        </p>
      )}

      {place.kind === 'gas' && (
        <label className="tick" inert={!inBrowser}>
          <input type="checkbox" checked={place.absent} onChange={(event) => store.changePlace(place.id, { absent: event.target.checked })} />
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
            check={check}
            maxLength={TEXT_LIMITS.where}
            placeholder={info.whereExample}
          />
          <Steps place={place} />
          <section>
            <Field
              label="What should they do there?"
              hint="How it turns, what tool it needs, what not to touch."
              lines
              value={place.notes}
              onChange={(notes) => store.changePlace(place.id, { notes })}
              check={check}
              maxLength={TEXT_LIMITS.notes}
              placeholder={info.notesExample}
            />
            <p className="warning">
              Never write alarm, door, gate or lockbox codes here. Anyone with the link could read them. Give codes by phone instead.
            </p>
          </section>
          <p>
            {floor ? `It has a pin on the plan “${floor.name}”. ` : 'No pin on a floor plan yet. That is a backup for the photos, so it can wait. '}
            <Go to={{ view: 'plan', place: place.id }}>{floor ? 'Move the pin' : 'Drop a pin'}</Go>
          </p>
        </>
      )}

      <div className="finish">
        {next ? (
          <Go to={{ view: 'place', id: next.id }} className="button primary">
            Next: {next.label}
          </Go>
        ) : (
          <Go to={{ view: 'share' }} className="button primary">
            Check and share
          </Go>
        )}
      </div>

      <details>
        <summary>Rename or delete this place</summary>
        <Field
          label="Name on the map"
          value={place.label}
          onChange={(label) => store.changePlace(place.id, { label })}
          check={notEmpty('It needs a name.')}
          maxLength={TEXT_LIMITS.label}
        />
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
