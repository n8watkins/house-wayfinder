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
const ALARM =
  /\b(?:burglar|burglary|intruder|intrusion|security|siren|alarms?|(?:dis)?arm(?:ing)? (?:panel|station|pad)|key[ -]?pads?|adt|brinks|dsc|frontpoint|ring (?:base station|hub)|simplisafe|vivint)\b/i

/** Where a text first gives away that there is a burglar alarm, or -1. */
const alarmAt = (text: string): number => text.replace(SAFETY_ALARM, (found) => ' '.repeat(found.length)).search(ALARM)

export const mentionsAlarm = (text: string): boolean => alarmAt(text) >= 0

/** What people call the shutoffs. A gas fireplace or a water heater is not one. */
const OFF = '(?:shut|cut|turn)[ -]?offs?'
const VALVE = '(?:(?:ball|gate) )?valve'
/** "Shutoff for the water" */
const offFor = (what: string) => String.raw`\b${OFF} (?:valve )?(?:for|of) (?:the )?${what}\b`
const SHUTOFF_NAMES: [Shutoff, string][] = [
  ['gas', String.raw`\bgas (?:(?:line|supply|service|main|isolation|emergency) )?(?:cock|main|meter|tank|tap|${VALVE}|stop|${OFF})|\bpropane\b|\blpg? tank|${offFor('gas')}`],
  ['water', String.raw`\bwater (?:(?:line|main|supply|service|isolation|stop) )?(?:mains?|meter|${VALVE}|${OFF})|\bmain water\b|\bcurb stop|\bstop ?(?:cock|tap)|${offFor('water')}`],
  [
    'electrical',
    String.raw`\bbreakers?\b|\b(?:circuit|fuse|main|power|electric(?:al|ity)?|service|distribution) ?(?:box|board|panel|disconnect)|\b(?:power|electric(?:al|ity)?) ${OFF}|\bmain (?:power |electric(?:al|ity)? )?switch|\bsub[ -]?panel|\bconsumer unit|${offFor('(?:electricity|power)')}`,
  ],
]
/** Only the rest of the name says of what, and without a word about it people mean the water. */
const MAIN_SHUTOFF = new RegExp(String.raw`\bmain (?:(?:line|supply|service) )?(?:meter|valve|${OFF})`, 'i')
const MAIN_OF: [Kind, RegExp][] = [
  ['gas', /\b(?:gas|propane)\b/i],
  ['electrical', /\b(?:electric(?:al|ity)?|power)\b/i],
]
const HVAC_NAME = /\b(?:air (?:condition|handler)|boiler|furnace|heating|heat pump|hvac|thermostat|a\/?c\b)/i
/** One of these has a valve of its own, which doesn't stop the water in the house. */
const FIXTURE = String.raw`(?:irrigation|sprinklers?|pool|spa|hot tub|jacuzzi|pond|fountain|toilet|sink|dishwasher|washer|washing machine|fridge|refrigerator|ice maker)\b(?! (?:area|bath|deck|house|room|shed|side))`
/** "Breaker room alarm" is not about the breakers. */
const ROOM = String.raw`(?! (?:room|closet|cupboard|hall|area)\b)`
/** From here on, a name says where something is, not what it is. */
const PLACED = /,| (?:above|across from|at|behind|below|beside|by|in|inside|left of|near|next to|on|opposite|outside|right of|under)\b/i

const isForFixture = (name: string, at: number): boolean =>
  new RegExp(String.raw`\b${FIXTURE}`, 'i').test(name.slice(0, at)) || new RegExp(String.raw` (?:for|of|to) (?:the )?${FIXTURE}`, 'i').test(name.slice(at))

/** The shutoff that a name is about, and where in the name it says so. */
function shutoffIn(name: string, after = ROOM): { kind: Kind; at: number; end: number } | undefined {
  return SHUTOFF_NAMES.flatMap(([kind, words]) => {
    const found = new RegExp(`(?:${words})${after}`, 'i').exec(name)
    if (!found || (kind === 'water' && isForFixture(name, found.index))) return []
    return [{ kind, at: found.index, end: found.index + found[0].length }]
  }).sort((one, other) => one.at - other.at)[0]
}

/**
 * The kind of a place somebody named themselves. A home can have a second gas
 * shutoff, which needs its warnings too, and an "alarm panel" stays off links
 * like the alarm it is. It goes by what the thing is, not by what it is next
 * to: a "gas shutoff by the alarm" is a gas shutoff, and a "boiler room alarm
 * keypad" is an alarm.
 */
export function kindOf(label: string): Kind {
  const whole = label.replace(/[()[\]:;\u2010-\u2015-]+/g, ' ').replace(/\s+/g, ' ').trim()
  const name = whole.split(PLACED)[0]!
  const shutoff = shutoffIn(name)
  const alarm = alarmAt(name)
  if (alarm >= 0) {
    // "Main panel (alarm)" says which panel. "Gas shutoff and alarm" is two things, and the first is needed in an emergency.
    const between = shutoff && name.slice(shutoff.end, alarm).trim()
    const isShutoffFirst = shutoff && shutoff.at < alarm && between !== '' && !(/^for(?: the)?$/.test(between!) && /(?:box|panel)$/i.test(name.slice(0, shutoff.end)))
    return isShutoffFirst ? shutoff.kind : 'alarm'
  }
  if (shutoff) return shutoff.kind
  const main = name.search(MAIN_SHUTOFF)
  const isHvac = HVAC_NAME.test(name)
  if (main >= 0) {
    const [of] = MAIN_OF.find(([, words]) => words.test(name)) ?? []
    if (of) return of
    if (!isHvac && !isForFixture(name, main)) return 'water'
  }
  if (isHvac) return 'hvac'
  return shutoffIn(name, '')?.kind ?? (alarmAt(whole) >= 0 ? 'alarm' : 'other')
}

/** Common extras, offered with one tap. They are all of kind "other". */
export const EXTRA_LABELS = ['Water heater', 'Sprinkler shutoff', 'Sump pump', 'Fire extinguisher', 'Attic access'] as const
