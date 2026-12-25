import { KIND_INFO } from './kinds'
import type { Place } from './model'
import { cleanLine, cleanLines } from './text'

/** What two versions disagree on, in words, for the person who has to choose one. */
export interface Difference {
  what: string
  mine: string
  theirs: string
}

export type Keep = 'mine' | 'theirs'

type Content = Omit<Place, 'id' | 'rev'>

interface Part {
  what: string
  fields: (keyof Content)[]
  /** What is compared. Text is cleaned the way the server does it, so a space at the end is no difference. */
  of: (place: Content) => unknown
  describe: (mine: Content, theirs: Content) => Omit<Difference, 'what'> & { what?: string }
}

export const quote = (text: string): string =>
  text === '' ? 'nothing' : `“${text.length > 80 ? `${text.slice(0, 80).trimEnd()}…` : text}”`

const inQuotes = (say: (place: Content) => string) => (mine: Content, theirs: Content) => ({ mine: quote(say(mine)), theirs: quote(say(theirs)) })

/** The parts of a place that two devices can change without getting in each other's way. */
const PARTS: Part[] = [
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
  {
    what: 'The way there',
    fields: ['steps'],
    of: ({ steps }) => steps.map(({ id, text, photoId, mark }) => [id, cleanLine(text), photoId, mark?.x, mark?.y]),
    describe: describeSteps,
  },
  { what: 'What to do there', fields: ['notes'], of: ({ notes }) => cleanLines(notes), describe: inQuotes(({ notes }) => notes) },
  {
    what: 'Pin',
    fields: ['pin'],
    of: ({ pin }) => pin && [pin.floorId, pin.x, pin.y],
    describe: ({ pin: mine }, { pin: theirs }) => ({ mine: mine ? 'as on this device' : 'none', theirs: theirs ? 'in another spot' : 'none' }),
  },
]

function describeSteps({ steps: mine }: Content, { steps: theirs }: Content): ReturnType<Part['describe']> {
  const count = (n: number) => (n === 1 ? '1 step' : `${n} steps`)
  if (mine.length !== theirs.length) return { mine: count(mine.length), theirs: count(theirs.length) }
  const at = mine.findIndex((step, i) => cleanLine(step.text) !== cleanLine(theirs[i]!.text))
  if (at < 0) return { mine: 'as on this device', theirs: 'other photos or circles' }
  // The front door is step 1.
  return { what: `Step ${at + 2}`, mine: quote(mine[at]!.text), theirs: quote(theirs[at]!.text) }
}

const isSame = ({ of }: Part, one: Content, other: Content) => JSON.stringify(of(one)) === JSON.stringify(of(other))

/** Whether two versions of a place say the same, whichever was saved last. */
export const isSameContent = (one: Content, other: Content): boolean => PARTS.every((part) => isSame(part, one, other))

/**
 * Puts two versions of a place together, part by part. What only one side
 * changed since `base` comes from that side. What each side changed in its own
 * way is a clash: a person has to choose, and `keep` says what they chose.
 */
export function merge(base: Content | undefined, mine: Place, theirs: Place, keep: Keep): { value: Place; clashes: Difference[] } {
  const value: Place = { ...mine, rev: theirs.rev }
  const clashes: Difference[] = []
  for (const part of PARTS) {
    if (isSame(part, mine, theirs)) continue
    const iChangedIt = !base || !isSame(part, base, mine)
    const theyChangedIt = !base || !isSame(part, base, theirs)
    if (iChangedIt && theyChangedIt) clashes.push({ what: part.what, ...part.describe(mine, theirs) })
    if (theyChangedIt && (!iChangedIt || keep === 'theirs')) {
      Object.assign(value, Object.fromEntries(part.fields.map((field) => [field, theirs[field]])))
    }
  }
  return { value, clashes }
}
