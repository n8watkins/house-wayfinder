'use client'

import { useRef, useState } from 'react'
import { Field, noCodes } from '@/components/Field'
import { Markable } from '@/components/Markable'
import { Ring } from '@/components/Marks'
import { KIND_INFO } from '@/lib/kinds'
import { COUNT_LIMITS, TEXT_LIMITS } from '@/lib/limits'
import { DEFAULT_FRONT_TEXT, type Place, type Step } from '@/lib/model'
import { earlierWords, stepsFromPhotos } from '@/lib/routes'
import { Go, useEditor } from './context'
import { PhotoTray } from './PhotoTray'

const ON_THE_WAY = ['Go in', 'Go straight on', 'Turn left', 'Turn right', 'Go through this door', 'Go downstairs', 'Go upstairs']
const ON_ARRIVAL = ['Open this door', 'It is on this wall', 'It is in the ring']

/** The way to a place: the front door, then one photo and one line at a time. The last step is the place itself. */
export function Steps({ place }: { place: Place }) {
  const { home, store } = useEditor()
  /** What the photo tray is open for: more steps, or a new photo for one step. */
  const [choosing, setChoosing] = useState<'more' | { step: string } | null>(null)
  const [removed, setRemoved] = useState<{ step: Step; at: number } | null>(null)
  const [said, setSaid] = useState('')
  const { steps } = place
  const room = COUNT_LIMITS.stepsPerPlace - steps.length

  const setSteps = (next: Step[]) => store.changePlace(place.id, { steps: next })
  const change = (id: string, changes: Partial<Step>) =>
    setSteps(steps.map((step) => (step.id === id ? { ...step, ...changes } : step)))

  const move = (from: number, by: -1 | 1) => {
    const next = [...steps]
    next.splice(from + by, 0, ...next.splice(from, 1))
    setSteps(next)
    setSaid(`Moved to step ${from + by + 2} of ${steps.length + 1}`)
  }

  const remove = (step: Step, at: number) => {
    setSteps(steps.filter(({ id }) => id !== step.id))
    setRemoved({ step, at })
  }

  const undo = () => {
    if (removed) setSteps([...steps.slice(0, removed.at), removed.step, ...steps.slice(removed.at)])
    setRemoved(null)
  }

  const onUse = (photoIds: string[]) => {
    if (choosing === 'more') {
      setRemoved(null)
      setSteps([...steps, ...stepsFromPhotos(home, photoIds)])
    } else if (choosing) {
      change(choosing.step, { photoId: photoIds[0] ?? null, mark: null })
    }
  }

  const front = home.photos.find((photo) => photo.id === home.frontPhotoId)

  return (
    <section aria-labelledby="steps-title">
      <h2 id="steps-title">The way there</h2>
      <ol className="steps">
        <li className="step front">
          <span className="number">1</span>
          {front ? (
            <img className="thumb" src={store.photoUrl(front.id, 'small')} alt="" width={front.width} height={front.height} />
          ) : (
            <span className="thumb none">No photo</span>
          )}
          <p>
            {home.frontText || DEFAULT_FRONT_TEXT}{' '}
            <span className="hint">
              Every place starts here. <Go to={{ view: 'overview' }}>Change</Go>
            </span>
          </p>
        </li>
        {steps.map((step, i) => (
          <StepRow
            key={step.id}
            place={place}
            step={step}
            index={i}
            onChange={(changes) => change(step.id, changes)}
            onMove={(by) => move(i, by)}
            onRemove={() => remove(step, i)}
            onChoosePhoto={() => setChoosing({ step: step.id })}
          />
        ))}
      </ol>
      <p className="unseen" aria-live="polite">
        {said}
      </p>
      {removed && (
        <p className="undo" role="status">
          Step removed.{' '}
          <button type="button" className="text" onClick={undo}>
            Undo
          </button>
        </p>
      )}
      {steps.length === 0 && (
        <p>Choose the photos that lead from the front door to the {place.label.toLowerCase()}, in the order you walk.</p>
      )}
      {room > 0 && (
        <div className="buttons">
          <button type="button" className={steps.length === 0 ? 'button primary' : 'button'} onClick={() => setChoosing('more')}>
            {steps.length === 0 ? 'Choose photos' : 'Add more photos'}
          </button>
          <button
            type="button"
            className="text"
            onClick={() => setSteps([...steps, { id: crypto.randomUUID(), text: '', photoId: null, mark: null }])}
          >
            Add a step without a photo
          </button>
        </div>
      )}
      {choosing && (
        <PhotoTray
          title={choosing === 'more' ? `To the ${place.label.toLowerCase()}` : 'Choose another photo'}
          hint={
            choosing === 'more' && (
              <>Tap the photos in the order you walk. The last one should show the {place.label.toLowerCase()} itself.</>
            )
          }
          many={choosing === 'more' ? { use: useLabel, max: room } : undefined}
          onUse={onUse}
          onClose={() => setChoosing(null)}
        />
      )}
    </section>
  )
}

const useLabel = (count: number) => (count === 0 ? 'Tap the photos in order' : count === 1 ? 'Use 1 photo' : `Use ${count} photos`)

interface StepRowProps {
  place: Place
  step: Step
  index: number
  onChange: (changes: Partial<Step>) => void
  onMove: (by: -1 | 1) => void
  onRemove: () => void
  onChoosePhoto: () => void
}

function StepRow({ place, step, index, onChange, onMove, onRemove, onChoosePhoto }: StepRowProps) {
  const { home, store } = useEditor()
  const row = useRef<HTMLLIElement>(null)
  const [opened, setOpened] = useState(false)
  const last = index === place.steps.length - 1
  const number = index + 2 // the front door is step 1
  const photo = home.photos.find(({ id }) => id === step.photoId)
  const ring = photo && step.mark && <Ring photo={photo} at={step.mark} />
  // The place itself is always shown large, ready for its ring.
  const large = last || opened

  const say = (words: string) => {
    onChange({ text: words })
    const box = row.current?.querySelector('textarea')
    box?.focus()
  }

  /** A phone's "next" key goes on to the next step's box. */
  const onEnter = (box: HTMLTextAreaElement) => {
    const next = row.current?.nextElementSibling?.querySelector('textarea')
    if (next) next.focus()
    else box.blur()
  }

  return (
    <li className={large && photo ? 'step large' : 'step'} ref={row}>
      <span className="number">{number}</span>
      {last && <p className={`arrived ${place.kind}`}>This is it: {place.label}</p>}
      {photo && large && (
        <Markable
          photo={photo}
          src={store.photoUrl(photo.id, 'full')}
          label={`Photo for step ${number}. Tap the exact spot to ring it, or use the arrow keys.`}
          name="Ring"
          mark={step.mark}
          onMark={(mark) => onChange({ mark })}
        >
          {ring}
        </Markable>
      )}
      {photo && !large && (
        <button type="button" className="thumb" aria-label={`Open the photo for step ${number} to ring a spot`} onClick={() => setOpened(true)}>
          <img src={store.photoUrl(photo.id, 'small')} alt="" width={photo.width} height={photo.height} />
          <svg viewBox={`0 0 ${photo.width} ${photo.height}`} aria-hidden="true">
            {ring}
          </svg>
        </button>
      )}
      {step.photoId && !photo && (
        <button type="button" className="thumb none" onClick={onChoosePhoto}>
          Photo missing. Choose it again
        </button>
      )}
      {photo && large && (
        <p className="hint">
          {step.mark ? 'Ring placed. Tap somewhere else to move it.' : last ? 'Tap the exact spot on the photo.' : 'Tap what they should look for.'}{' '}
          {step.mark && (
            <button type="button" className="text" onClick={() => onChange({ mark: null })}>
              Remove ring
            </button>
          )}
        </p>
      )}
      <div className="words">
        <Field
          label={`Directions for step ${number}`}
          hideLabel
          value={step.text}
          onChange={(text) => onChange({ text })}
          check={noCodes(`${KIND_INFO[place.kind].name} ${place.label}`)}
          maxLength={TEXT_LIMITS.step}
          enterKeyHint="next"
          onEnter={onEnter}
          placeholder={last ? 'What do they look for here?' : 'What do they do here?'}
        />
        {step.text === '' && (
          <div className="phrases" role="group" aria-label={`Quick words for step ${number}`}>
            {[...earlierWords(home, place, step.photoId), ...(last ? ON_ARRIVAL : ON_THE_WAY)].map((words) => (
              <button type="button" key={words} onClick={() => say(words)}>
                {words}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="tools">
        {/* Not "disabled": that would drop the keyboard's place in the page at the top of the list. */}
        <button type="button" aria-label={`Move step ${number} up`} aria-disabled={index === 0} onClick={() => index > 0 && onMove(-1)}>
          Up
        </button>
        <button type="button" aria-label={`Move step ${number} down`} aria-disabled={last} onClick={() => !last && onMove(1)}>
          Down
        </button>
        {photo && !last && (
          <button type="button" aria-expanded={opened} aria-label={`Ring a spot on photo ${number}`} onClick={() => setOpened(!opened)}>
            Ring
          </button>
        )}
        <button type="button" aria-label={`${step.photoId ? 'Swap' : 'Add'} the photo for step ${number}`} onClick={onChoosePhoto}>
          {step.photoId ? 'Swap' : 'Add'}
        </button>
        <button type="button" aria-label={`Remove step ${number}`} onClick={onRemove}>
          Remove
        </button>
      </div>
    </li>
  )
}
