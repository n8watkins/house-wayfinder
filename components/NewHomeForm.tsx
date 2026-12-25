'use client'

import { useState } from 'react'
import { Field, notEmpty, phoneNumber } from '@/components/Field'
import { useInBrowser } from '@/components/LocalTime'
import { api } from '@/lib/client/api'
import { HOME_NAME } from '@/lib/guard'
import { EXTRA_LABELS, KIND_INFO, KINDS, type Kind } from '@/lib/kinds'
import { TEXT_LIMITS } from '@/lib/limits'

const PLACES: { kind: Kind; label: string }[] = [
  ...KINDS.filter((kind) => kind !== 'other').map((kind) => ({ kind, label: KIND_INFO[kind].label })),
  ...EXTRA_LABELS.map((label) => ({ kind: 'other' as const, label })),
]
/** What nearly every home has. */
const USUAL = PLACES.filter(({ kind }) => kind !== 'other').map(({ label }) => label)

export function NewHomeForm() {
  const [id] = useState(() => crypto.randomUUID())
  const [name, setName] = useState('')
  const [contactName, setContactName] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [chosen, setChosen] = useState<string[]>(USUAL)
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false })
  const inBrowser = useInBrowser()

  const create = async () => {
    setState({ busy: true })
    try {
      const places = PLACES.filter(({ label }) => chosen.includes(label))
      await api('POST', '/api/homes', { body: { id, name, contactName, contactPhone, places } })
      window.location.assign(`/homes/${id}`)
    } catch (error) {
      setState({ busy: false, error: error instanceof Error ? error.message : 'The home was not added. Try again.' })
    }
  }

  return (
    <form
      inert={!inBrowser}
      onSubmit={(event) => {
        event.preventDefault()
        void create()
      }}
    >
      <Field
        label="Name"
        hint="A nickname, not the address: anyone with a link can see it."
        value={name}
        onChange={setName}
        about={HOME_NAME}
        check={notEmpty('It needs a name.')}
        maxLength={TEXT_LIMITS.propertyName}
        placeholder="Juniper House"
        required
      />
      <Field
        label="Who should they call if they get stuck?"
        value={contactName}
        onChange={setContactName}
        maxLength={TEXT_LIMITS.contactName}
        placeholder="Dana"
      />
      <Field
        label="Their phone number"
        hint="Shown on every link. Leave it empty to show no one."
        inputMode="tel"
        value={contactPhone}
        onChange={setContactPhone}
        about={null}
        check={phoneNumber}
        maxLength={TEXT_LIMITS.contactPhone}
      />
      <fieldset>
        <legend>What will you map?</legend>
        <p className="hint">You can add or remove places later.</p>
        <div className="choices">
          {PLACES.map(({ label }) => (
            <label key={label}>
              <input
                type="checkbox"
                checked={chosen.includes(label)}
                onChange={({ target }) => setChosen(target.checked ? [...chosen, label] : chosen.filter((other) => other !== label))}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div role="alert">{state.error && <p className="error">{state.error}</p>}</div>
      <div className="buttons">
        <button type="submit" className="button primary" disabled={state.busy}>
          Add home
        </button>
      </div>
    </form>
  )
}
