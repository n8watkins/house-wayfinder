'use client'

import { useState } from 'react'
import { Field } from '@/components/Field'
import { Sign } from '@/components/Icon'
import { EXTRA_LABELS, KIND_INFO, kindOf, KINDS, type Kind } from '@/lib/kinds'
import { COUNT_LIMITS, TEXT_LIMITS } from '@/lib/limits'
import { placeStatus } from '@/lib/readiness'
import { Go, useEditor } from './context'

/** Every place in this home and how far along it is. */
export function PlaceList({ current }: { current?: string }) {
  const { home } = useEditor()
  return (
    <ul className="places-list">
      {home.places.map((place) => {
        const status = placeStatus(place, home)
        return (
          <li key={place.id}>
            <Go to={{ view: 'place', id: place.id }} className={status.state} aria-current={place.id === current ? 'page' : undefined}>
              <Sign kind={place.kind} />
              <span>
                <b>{place.label}</b> <span>{status.text}</span>
                {place.kind === 'alarm' && <span>Stays off links</span>}
              </span>
              {status.state === 'ready' && <i className="done" role="img" aria-label="Ready" />}
            </Go>
          </li>
        )
      })}
    </ul>
  )
}

const COMMON: { kind: Kind; label: string }[] = [
  ...KINDS.filter((kind) => kind !== 'other').map((kind) => ({ kind, label: KIND_INFO[kind].label })),
  ...EXTRA_LABELS.map((label) => ({ kind: 'other' as const, label })),
]

/** One tap for the usual places, and a box for anything else. */
export function AddPlace() {
  const { home, store } = useEditor()
  const [label, setLabel] = useState('')
  const [said, setSaid] = useState('')
  const missing = COMMON.filter((place) => !home.places.some((known) => known.label === place.label))
  if (home.places.length >= COUNT_LIMITS.placesPerProperty) return <p className="hint">This home has as many places as a map can show.</p>

  const add = (kind: Kind, name: string) => {
    store.addPlace(kind, name)
    setSaid(`${name} added`)
  }

  return (
    <details>
      <summary>Add a place</summary>
      <div className="phrases">
        {missing.map((place) => (
          <button type="button" key={place.label} onClick={() => add(place.kind, place.label)}>
            {place.label}
          </button>
        ))}
      </div>
      <form
        className="inline"
        data-unadded={label.trim() === '' ? undefined : ''}
        onSubmit={(event) => {
          event.preventDefault()
          if (label.trim() === '') return
          add(kindOf(label), label.trim())
          setLabel('')
        }}
      >
        <Field
          label="Something else"
          hint={label.trim() === '' ? 'A second one of something? Say which: Gas shutoff, guest house.' : 'Press Add to put it on the list.'}
          value={label}
          onChange={setLabel}
          maxLength={TEXT_LIMITS.label}
          example="Pool pump"
        />
        <button type="submit" className="button">
          Add
        </button>
      </form>
      <p className="unseen" role="status">
        {said}
      </p>
    </details>
  )
}
