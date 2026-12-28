'use client'

import { Fragment, useEffect, useRef, useState, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { Field } from '@/components/Field'
import { Markable } from '@/components/Markable'
import { Ring } from '@/components/Marks'
import { aboutPlace } from '@/lib/kinds'
import { COUNT_LIMITS, TEXT_LIMITS } from '@/lib/limits'
import { DEFAULT_FRONT_TEXT, type Place, type Step } from '@/lib/model'
import { countsDoors, earlierWords, stepsFromPhotos } from '@/lib/routes'
import { Go, useEditor } from './context'
import { PhotoTray } from './PhotoTray'
import { Picture } from './Picture'

const ON_THE_WAY = ['Go in', 'Go straight on', 'Turn left', 'Turn right', 'Go through this door', 'Go downstairs', 'Go upstairs']
const ON_ARRIVAL = ['Open this door', 'It is on this wall', 'It is in the circle']

/** The way to a place: the front door, then one photo and one line at a time. The last step is the place itself. */
export function Steps({ place }: { place: Place }) {
  const { home, store } = useEditor()
  /** What the photo tray is open for: more steps, or a new photo for one step. */
  const [choosing, setChoosing] = useState<'more' | { step: string } | null>(null)
  /** Steps taken out in a row, and where each one was. */
  const [takenOut, setRemoved] = useState<{ step: Step; at: number }[]>([])
  const [said, setSaid] = useState('')
  /** Nothing has been written on this map yet, so this is the moment for the tip about dictating. */
  const [isFirst] = useState(() => home.places.every((known) => known.steps.every(({ text }) => text === '')))
  const { steps } = place
  // One can come back with another device's version of the way.
  const removed = takenOut.filter(({ step }) => !steps.some(({ id }) => id === step.id))
  const room = COUNT_LIMITS.stepsPerPlace - steps.length
  // Once the last photo is circled, the way ends there. What is added after that belongs before it.
  const isFinished = Boolean(steps.at(-1)?.mark)
  const addAt = isFinished ? steps.length - 1 : steps.length

  /** The step to go to once it is on the page and the tray is out of the way. */
  const arriving = useRef<string | null>(null)
  useEffect(() => {
    const row = choosing ? null : document.getElementById(`step-${arriving.current}`)
    if (!row) return
    arriving.current = null
    row.scrollIntoView()
    // Its photo says what to write. Without one, writing is all there is to do.
    const target = row.querySelector('.thumb:not(.none), .markable') ? row : row.querySelector('textarea')
    target?.focus({ preventScroll: true })
  }, [steps, choosing])

  const setSteps = (next: Step[]) => store.changePlace(place.id, { steps: next })
  /** Goes by the steps as they are now: a new photo can take a while, and nothing written since may be lost. */
  const change = (id: string, changes: Partial<Step>) =>
    store.changePlace(place.id, (now) => ({ steps: now.steps.map((step) => (step.id === id ? { ...step, ...changes } : step)) }))

  const move = (from: number, by: -1 | 1, button: HTMLElement) => {
    const next = [...steps]
    next.splice(from + by, 0, ...next.splice(from, 1))
    const before = button.getBoundingClientRect().top
    flushSync(() => {
      setSteps(next)
      setRemoved([])
      setSaid(`Moved to step ${from + by + 2} of ${steps.length + 1}`)
    })
    // The button stays under the finger, so a second tap moves the same step again.
    window.scrollBy(0, button.getBoundingClientRect().top - before)
  }

  const removedAt = useRef(-Infinity)
  const remove = (step: Step, at: number, { timeStamp }: MouseEvent) => {
    setSteps(steps.filter(({ id }) => id !== step.id))
    setRemoved([...removed, { step, at }])
    removedAt.current = timeStamp
  }
  /** The rest moves up under the finger, so a double tap would also circle a spot there or move another step. */
  const ignoreDoubleTap = (event: MouseEvent) => {
    if (event.timeStamp - removedAt.current > 450) return
    event.preventDefault()
    event.stopPropagation()
  }

  const undo = () => {
    setSteps(removed.reduceRight((list, { step, at }) => [...list.slice(0, at), step, ...list.slice(at)], steps))
    setRemoved([])
    arriving.current = removed.at(-1)?.step.id ?? null
  }

  const add = (more: Step[]) => {
    setSteps([...steps.slice(0, addAt), ...more, ...steps.slice(addAt)])
    setRemoved([])
    arriving.current = more[0]?.id ?? null
  }

  const onUse = (photoIds: string[]) => {
    if (choosing === 'more') add(stepsFromPhotos(home, photoIds))
    else if (choosing) change(choosing.step, { photoId: photoIds[0] ?? null, mark: null })
  }

  const undoAt = Math.min(removed.at(-1)?.at ?? -1, steps.length)
  const undoRow = (
    <li className="undo">
      <span role="status">{removed.length === 1 ? 'Step removed.' : `${removed.length} steps removed.`}</span>{' '}
      <button type="button" className="text" autoFocus onClick={undo}>
        Undo
      </button>
    </li>
  )

  const front = home.photos.find((photo) => photo.id === home.frontPhotoId)

  return (
    <section aria-labelledby="steps-title">
      <h2 id="steps-title">The way there</h2>
      <p className="hint">No codes and no hidden keys: anyone with the link can read this. Give those by phone.</p>
      <ol className="steps" onClickCapture={ignoreDoubleTap}>
        <li className="step front">
          <span className="number">1</span>
          {front ? (
            <Picture className="thumb" photo={front} size="small" />
          ) : (
            <span className="thumb none">No photo</span>
          )}
          <p>
            {home.frontText || DEFAULT_FRONT_TEXT}{' '}
            <span className="hint">
              Every route starts here. <Go to={{ view: 'overview' }}>Change</Go>
            </span>
          </p>
        </li>
        {steps.map((step, i) => (
          <Fragment key={step.id}>
            {i === undoAt && undoRow}
            <StepRow
              place={place}
              step={step}
              index={i}
              tip={isFirst && i === 0}
              onChange={(changes) => change(step.id, changes)}
              onMove={(by, button) => move(i, by, button)}
              onRemove={(event) => remove(step, i, event)}
              onChoosePhoto={() => setChoosing({ step: step.id })}
            />
          </Fragment>
        ))}
        {undoAt === steps.length && undoRow}
      </ol>
      <p className="unseen" aria-live="polite">
        {said}
      </p>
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
            onClick={() => add([{ id: crypto.randomUUID(), text: '', photoId: null, mark: null }])}
          >
            Add a step without a photo
          </button>
        </div>
      )}
      {choosing && (
        <PhotoTray
          title={choosing === 'more' ? `To the ${place.label.toLowerCase()}` : 'Choose another photo'}
          hint={
            choosing === 'more' &&
            (isFinished ? (
              <>These go in just before the last photo, the one of the {place.label.toLowerCase()}. You can move them afterwards.</>
            ) : (
              <>
                Tap the photos in the order you walk. The front door is number 1 already, and the last one should show the{' '}
                {place.label.toLowerCase()} itself.
              </>
            ))
          }
          many={choosing === 'more' ? { use: useLabel, max: room, first: addAt + 2 } : undefined}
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
  tip: boolean
  onChange: (changes: Partial<Step>) => void
  onMove: (by: -1 | 1, button: HTMLElement) => void
  onRemove: (event: MouseEvent) => void
  onChoosePhoto: () => void
}

function StepRow({ place, step, index, tip, onChange, onMove, onRemove, onChoosePhoto }: StepRowProps) {
  const { home } = useEditor()
  const row = useRef<HTMLLIElement>(null)
  const [opened, setOpened] = useState(false)
  const last = index === place.steps.length - 1
  const number = index + 2 // the front door is step 1
  const photo = home.photos.find(({ id }) => id === step.photoId)
  const ring = photo && step.mark && <Ring photo={photo} at={step.mark} />
  // The place itself is always shown large, ready for its ring.
  const large = last || opened

  /** Goes up with every quick word, which takes the place of whatever is in the box. */
  const [said, setSaid] = useState(0)
  const say = (words: string) => {
    flushSync(() => {
      onChange({ text: words })
      setSaid(said + 1)
    })
    const box = row.current?.querySelector('textarea')
    box?.focus()
  }

  const tapMove = (by: -1 | 1) => (event: MouseEvent<HTMLButtonElement>) => {
    if (by === -1 ? index > 0 : !last) onMove(by, event.currentTarget)
  }

  const removeMark = () => {
    onChange({ mark: null })
    row.current?.querySelector<HTMLElement>('.markable')?.focus({ preventScroll: true })
  }

  /** A phone's "next" key goes on to the next step's box. */
  const onEnter = (box: HTMLTextAreaElement) => {
    const next = row.current?.nextElementSibling?.querySelector('textarea')
    if (next) next.focus()
    else box.blur()
  }

  return (
    <li className={large && photo ? 'step large' : 'step'} id={`step-${step.id}`} tabIndex={-1} ref={row}>
      <span className="number">{number}</span>
      {last && <p className={`arrived ${place.kind}`}>This is it: {place.label}</p>}
      {photo && large && (
        <Markable
          photo={photo}
          picture={<Picture photo={photo} size="full" />}
          label={`Photo for step ${number}. Tap the exact spot to circle it, or use the arrow keys.`}
          name="Circle"
          autoFocus={opened}
          mark={step.mark}
          onMark={(mark) => onChange({ mark })}
        >
          {ring}
        </Markable>
      )}
      {photo && !large && (
        <button type="button" className="thumb" aria-label={`Open the photo for step ${number} to circle a spot`} onClick={() => setOpened(true)}>
          <Picture photo={photo} size="small" />
          <svg viewBox={`0 0 ${photo.width} ${photo.height}`} aria-hidden="true">
            {ring}
          </svg>
        </button>
      )}
      {step.photoId && !photo && (
        <button type="button" className="thumb none" onClick={onChoosePhoto}>
          Photo not here yet
        </button>
      )}
      {photo && large && (
        <div>
          <p className="hint">
            {step.mark ? 'Circle placed. Tap somewhere else to move it.' : last ? 'Tap the exact spot on the photo.' : 'Tap what they should look for.'}
          </p>
          <div className="buttons">
            {step.mark && (
              <button type="button" className="text" onClick={removeMark}>
                Remove circle
              </button>
            )}
            <button type="button" className="text" onClick={onChoosePhoto}>
              Use another photo
            </button>
          </div>
        </div>
      )}
      <div className="words">
        {step.photoId && !photo && (
          <p className="hint">If you added this photo on another phone, open this home there while it has signal. Otherwise choose it again.</p>
        )}
        <Field
          key={said}
          label={`Directions for step ${number}`}
          hideLabel
          value={step.text}
          onChange={(text) => onChange({ text })}
          about={aboutPlace(place)}
          maxLength={TEXT_LIMITS.step}
          enterKeyHint="next"
          onEnter={onEnter}
          placeholder={last ? 'What do they look for here?' : 'What do they do here?'}
        />
        {!step.mark && countsDoors(step.text) && (
          <p className="hint" role="status">
            Doors are easy to miscount. {photo ? 'Circle this one on the photo, or say what it looks like.' : 'Say what this one looks like.'}
          </p>
        )}
        {tip && step.text === '' && (
          <p className="hint">
            A few words are enough, because the photo shows the rest.
            <span className="touch-only"> Quicker than typing: tap the microphone on your keyboard and say it.</span>
          </p>
        )}
        {step.text === '' && (
          <div className="phrases" role="group" aria-label={`Quick words for step ${number}`}>
            {[...new Set([...earlierWords(home, place, step.photoId), ...(last ? ON_ARRIVAL : ON_THE_WAY)])].map((words) => (
              <button type="button" key={words} onClick={() => say(words)}>
                {words}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="tools">
        {/* Not "disabled": that would drop the keyboard's place in the page at the top of the list. */}
        <button type="button" aria-label={`Move step ${number} up`} aria-disabled={index === 0} onClick={tapMove(-1)}>
          Up
        </button>
        <button type="button" aria-label={`Move step ${number} down`} aria-disabled={last} onClick={tapMove(1)}>
          Down
        </button>
        {photo && !last && (
          <button type="button" aria-expanded={opened} aria-label={`Circle a spot on photo ${number}`} onClick={() => setOpened(!opened)}>
            Circle
          </button>
        )}
        {!photo && (
          <button type="button" aria-label={`${step.photoId ? 'Use another' : 'Add a'} photo for step ${number}`} onClick={onChoosePhoto}>
            {step.photoId ? 'Use another photo' : 'Add a photo'}
          </button>
        )}
        <button type="button" aria-label={`Remove step ${number}`} onClick={onRemove}>
          Remove
        </button>
      </div>
    </li>
  )
}
