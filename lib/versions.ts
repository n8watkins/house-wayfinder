import { KIND_INFO } from './kinds'
import type { Floor, Place, Step } from './model'
import { cleanLine, cleanLines } from './text'

/** What two versions disagree on, in words, for the person who has to choose one. */
export interface Difference {
  what: string
  mine: string
  theirs: string
}

export type Keep = 'mine' | 'theirs'

type Content = Omit<Place, 'id' | 'rev'>

/** Something that two devices can change without getting in each other's way. */
interface Part<T> {
  what: string
  fields: (keyof T)[]
  /** What is compared. Text is cleaned the way the server does it, so a space at the end is no difference. */
  of: (whole: T) => unknown
  describe: (mine: T, theirs: T) => Omit<Difference, 'what'>
}

const LETTERS_SHOWN = 80

const quote = (text: string, from = 0): string => {
  if (text === '') return 'nothing'
  const rest = text.slice(from)
  return `“${from > 0 ? '…' : ''}${rest.length > LETTERS_SHOWN ? `${rest.slice(0, LETTERS_SHOWN).trimEnd()}…` : rest}”`
}

/** Two versions of a text. Long ones begin a few words before the first difference, or both would look the same. */
export function quoteBoth(mine: string, theirs: string): Omit<Difference, 'what'> {
  let same = 0
  while (same < mine.length && mine[same] === theirs[same]) same++
  const isLong = Math.max(mine.length, theirs.length) > LETTERS_SHOWN && same > LETTERS_SHOWN / 2
  const from = isLong ? mine.lastIndexOf(' ', same - 20) + 1 : 0
  return { mine: quote(mine, from), theirs: quote(theirs, from) }
}

const inQuotes =
  <T>(say: (whole: T) => string) =>
  (mine: T, theirs: T) => quoteBoth(say(mine), say(theirs))

/** A place, but for its steps. */
const PLACE_PARTS: Part<Content>[] = [
  { what: 'Name', fields: ['label'], of: ({ label }) => cleanLine(label), describe: inQuotes(({ label }) => label) },
  {
    // Together, because only gas can be "not in this home".
    what: 'What it is',
    fields: ['kind', 'absent'],
    of: ({ kind, absent }) => [kind, absent],
    describe: (...both) => {
      const [mine, theirs] = both.map(({ kind, absent }) => (absent ? 'not in this home' : KIND_INFO[kind].name)) as [string, string]
      return { mine, theirs }
    },
  },
  { what: 'Where it is', fields: ['where'], of: ({ where }) => cleanLine(where), describe: inQuotes(({ where }) => where) },
  { what: 'What to do there', fields: ['notes'], of: ({ notes }) => cleanLines(notes), describe: inQuotes(({ notes }) => notes) },
  {
    what: 'Pin',
    fields: ['pin'],
    of: ({ pin }) => pin && [pin.floorId, pin.x, pin.y],
    describe: ({ pin: mine }, { pin: theirs }) => ({ mine: mine ? 'as on this device' : 'none', theirs: theirs ? 'in another spot' : 'none' }),
  },
]

const STEP_PARTS: Part<Step>[] = [
  { what: 'Step', fields: ['text'], of: ({ text }) => cleanLine(text), describe: inQuotes(({ text }) => text) },
  {
    // Together, because a circle is around something on that photo.
    what: 'Photo of step',
    fields: ['photoId', 'mark'],
    of: ({ photoId, mark }) => [photoId, mark?.x, mark?.y],
    describe: () => ({ mine: 'as on this device', theirs: 'another photo or circle' }),
  },
]

const FLOOR_PARTS: Part<Floor>[] = [
  { what: 'Name', fields: ['name'], of: ({ name }) => cleanLine(name), describe: inQuotes(({ name }) => name) },
  { what: 'Picture', fields: ['photoId'], of: ({ photoId }) => photoId, describe: () => ({ mine: 'as on this device', theirs: 'another one' }) },
]

const isSame = <T>(parts: Part<T>[], one: T, other: T) => parts.every(({ of }) => JSON.stringify(of(one)) === JSON.stringify(of(other)))
const isSameStep = (one: Step | undefined, other: Step | undefined) => (one && other ? isSame(STEP_PARTS, one, other) : one === other)
const isSameOrder = (some: Step[], others: Step[]) => some.map(({ id }) => id).join() === others.map(({ id }) => id).join()
const same = (steps: Step[], { id }: Step) => steps.find((step) => step.id === id)

/**
 * Which side changed something. `known` is what the edit on this device began
 * from and every version it has sent since: any of those can have arrived
 * without an answer, so finding one of them again is no change by the others.
 */
export function changedBy<T>(known: T[], mine: T, theirs: T, isSame: (one: T, other: T) => boolean): 'nobody' | 'me' | 'them' | 'both' {
  if (isSame(mine, theirs)) return 'nobody'
  if (known.some((version) => isSame(version, theirs))) return 'me'
  return known.length > 0 && known.every((version) => isSame(version, mine)) ? 'them' : 'both'
}

/** Whether two versions of a place say the same, whichever was saved last. */
export const isSameContent = (one: Content, other: Content): boolean =>
  isSame(PLACE_PARTS, one, other) && isSameOrder(one.steps, other.steps) && one.steps.every((step, i) => isSameStep(step, other.steps[i]))

/**
 * Puts two versions of a place together, part by part. What only one side
 * changed comes from that side. What each side changed in its own way is a
 * clash: a person has to choose, and `keep` says what they chose.
 */
export function merge(known: Content[], mine: Place, theirs: Place, keep: Keep): { value: Place; clashes: Difference[] } {
  const place = mergeParts<Content>(PLACE_PARTS, known, mine, theirs, keep)
  const way = mergeSteps(known.map(({ steps }) => steps), mine.steps, theirs.steps, keep)
  return { value: { ...mine, ...place.value, steps: way.steps, rev: theirs.rev }, clashes: [...place.clashes, ...way.clashes] }
}

/** The same for a floor plan, which can be turned on the phone while the laptop gives it a name. */
export const mergeFloors = (known: Floor[], mine: Floor, theirs: Floor, keep: Keep) => mergeParts(FLOOR_PARTS, known, mine, theirs, keep)
export const isSameFloor = (one: Floor, other: Floor): boolean => isSame(FLOOR_PARTS, one, other)

function mergeParts<T>(parts: Part<T>[], known: T[], mine: T, theirs: T, keep: Keep): { value: T; clashes: Difference[] } {
  const value = { ...mine }
  const clashes: Difference[] = []
  for (const part of parts) {
    const who = changedBy(known, mine, theirs, (one, other) => isSame([part], one, other))
    if (who === 'both') clashes.push({ what: part.what, ...part.describe(mine, theirs) })
    if (who === 'them' || (who === 'both' && keep === 'theirs')) for (const field of part.fields) value[field] = theirs[field]
  }
  return { value, clashes }
}

/** Step by step, because the words are often typed on a laptop while the photos are chosen and circled on a phone. */
function mergeSteps(known: Step[][], mine: Step[], theirs: Step[], keep: Keep): { steps: Step[]; clashes: Difference[] } {
  const clashes: Difference[] = []
  const versionsOf = (step: Step) => known.map((steps) => same(steps, step))

  // Which steps there are, and in which order, comes from the side that changed that.
  const who = changedBy(known, mine, theirs, isSameOrder)
  let way = who === 'them' ? theirs : mine
  const other = who === 'them' ? mine : theirs
  const isDropped = (step: Step) => !same(way, step) && changedBy(versionsOf(step), same(mine, step), same(theirs, step), isSameStep) === 'both'
  // Two different routes, or one without a step that the other side was still writing.
  if (who === 'both' || other.some(isDropped)) {
    clashes.push({ what: 'The way there', ...describeWays(mine, theirs) })
    way = keep === 'mine' ? mine : theirs
  }

  const steps = way.map((step) => {
    const [my, their] = [same(mine, step), same(theirs, step)]
    if (!my || !their) return step
    const merged = mergeParts(STEP_PARTS, versionsOf(step).filter((version) => version !== undefined), my, their, keep)
    // Its number on this page, where the front door is step 1.
    const number = mine.indexOf(my) + 2
    clashes.push(...merged.clashes.map(({ what, ...versions }) => ({ what: `${what} ${number}`, ...versions })))
    return merged.value
  })
  return { steps, clashes }
}

function describeWays(...ways: [mine: Step[], theirs: Step[]]): Omit<Difference, 'what'> {
  const [mine, theirs] = ways.map((steps, i) => {
    const only = steps.filter((step) => step.text !== '' && !same(ways[1 - i]!, step)).map(({ text }) => quote(text))
    const count = steps.length === 1 ? '1 step' : `${steps.length} steps`
    return only.length === 0 ? count : `${count}, and only ${i === 0 ? 'here' : 'there'}: ${only.join(', ')}`
  }) as [string, string]
  return mine === theirs ? { mine: 'as on this device', theirs: 'other steps, or in another order' } : { mine, theirs }
}
