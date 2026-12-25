/** The kinds of place a map can show, in the order they are listed. */
export const KINDS = ['water', 'gas', 'electrical', 'hvac', 'alarm', 'other'] as const
export type Kind = (typeof KINDS)[number]

/** The three a person may need in an emergency: always first, and never silently missing. */
export const SHUTOFFS = ['water', 'gas', 'electrical'] as const
export type Shutoff = (typeof SHUTOFFS)[number]

export function isShutoff(kind: Kind): kind is Shutoff {
  return (SHUTOFFS as readonly string[]).includes(kind)
}

interface KindInfo {
  /** The name a new place of this kind starts with. */
  label: string
  /** The kind on its own, for pickers. */
  name: string
  /** Example text in the "where is it" box. */
  whereExample: string
  /** What the notes box is for, and example text in it. */
  notesHint: string
  notesExample: string
}

const VALVE_HINT = 'How it turns, and what not to touch. If it needs a tool, say so in the line at the top.'

export const KIND_INFO: Record<Kind, KindInfo> = {
  water: {
    label: 'Water shutoff',
    name: 'Water',
    whereExample: 'Laundry room, low cupboard left of the washer',
    notesHint: VALVE_HINT,
    notesExample: 'Turn the red lever until it sits across the pipe.',
  },
  gas: {
    label: 'Gas shutoff',
    name: 'Gas',
    whereExample: 'Outside, right side, behind the gate. Bring a 12 inch wrench.',
    notesHint: VALVE_HINT,
    notesExample: 'A quarter turn, until the flat part sits across the pipe.',
  },
  electrical: {
    label: 'Electrical panel',
    name: 'Electrical',
    whereExample: 'Basement, far wall of the utility room',
    notesHint: 'Which switch turns everything off, and what not to touch.',
    notesExample: 'The main switch is at the top. The list inside the door says what each breaker does.',
  },
  hvac: {
    label: 'Heating and cooling',
    name: 'HVAC',
    whereExample: 'Basement utility room, left of the door',
    notesHint: 'How to turn it off and on again, and what not to touch.',
    notesExample: 'The red switch on the wall turns the furnace off.',
  },
  alarm: {
    // "Security" on purpose: someone hearing a smoke alarm must not go looking for this one.
    label: 'Security alarm keypad',
    name: 'Alarm',
    whereExample: 'Coat closet, first door on the right',
    notesHint: 'Who to call about it, and what not to touch. Never the code.',
    notesExample: 'The alarm company’s number is on the sticker below it.',
  },
  other: {
    label: '',
    name: 'Something else',
    whereExample: 'Kitchen, right of the back door',
    notesHint: 'How it works, and what not to touch.',
    notesExample: 'Press the black button to reset it.',
  },
}

/** What the texts of a place are about, for the code guard. */
export const aboutPlace = ({ kind, label }: { kind: Kind; label: string }): string => `${KIND_INFO[kind].name} ${label}`

/** Alarms that anyone in the house should be able to find, and that nobody could misuse. */
const SAFETY_ALARM = /\b(?:smoke|fire|heat|monoxide|co|gas|pump|sump|water|flood|leak|pool|septic|tank|temperature|freezer)[ -]alarms?\b/gi
/** Everything else that is called an alarm, or is known by the name of the company that made it. */
const ALARM = /\b(?:burglar|intruder|security|siren|alarms?|key ?pads?|adt|brinks|frontpoint|simplisafe|vivint)\b/i

/** Where a text first gives away that there is a burglar alarm, or -1. */
const alarmAt = (text: string): number => text.replace(SAFETY_ALARM, (found) => ' '.repeat(found.length)).search(ALARM)

export const mentionsAlarm = (text: string): boolean => alarmAt(text) >= 0

const NAMED: [Kind, RegExp][] = [
  ['gas', /\bgas (?:main|meter|shut-?off|valve)|\bpropane\b/i],
  ['water', /\b(?:water|main) (?:main|meter|shut-?off|valve)/i],
  ['electrical', /\b(?:breaker|electric(?:al)?|fuse|power) ?(?:box|panel|shut-?off)|\bsub-?panel|\bmain breaker/i],
  ['hvac', /\b(?:air condition|boiler|furnace|heat pump|hvac|thermostat)/i],
]

/**
 * The kind of a place somebody named themselves. A home can have a second gas
 * shutoff, which needs its warnings too, and an "alarm panel" stays off links
 * like the alarm it is. A "gas shutoff by the alarm" is a gas shutoff.
 */
export function kindOf(label: string): Kind {
  const [kind, words] = NAMED.find(([, words]) => words.test(label)) ?? ['other' as const]
  const alarm = alarmAt(label)
  return alarm >= 0 && !(words && label.search(words) < alarm) ? 'alarm' : kind
}

/** Common extras, offered with one tap. They are all of kind "other". */
export const EXTRA_LABELS = ['Water heater', 'Sprinkler shutoff', 'Sump pump', 'Fire extinguisher', 'Attic access'] as const
