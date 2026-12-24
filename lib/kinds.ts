/** The kinds of place a map can show, in the order they are listed. */
export const KINDS = ['water', 'gas', 'electrical', 'hvac', 'alarm', 'other'] as const
export type Kind = (typeof KINDS)[number]

/** The three a person may need in an emergency: always first, and never silently missing. */
export const SHUTOFFS = ['water', 'gas', 'electrical'] as const
export type Shutoff = (typeof SHUTOFFS)[number]

export function isKind(value: unknown): value is Kind {
  return typeof value === 'string' && (KINDS as readonly string[]).includes(value)
}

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
  /** Example text in the notes box. */
  notesExample: string
}

export const KIND_INFO: Record<Kind, KindInfo> = {
  water: {
    label: 'Water shutoff',
    name: 'Water',
    whereExample: 'Laundry room, low cupboard left of the washer',
    notesExample: 'Turn the red lever until it sits across the pipe.',
  },
  gas: {
    label: 'Gas shutoff',
    name: 'Gas',
    whereExample: 'Outside, right side of the house, behind the gate',
    notesExample: 'Needs a 12 inch wrench. One hangs on the fence post.',
  },
  electrical: {
    label: 'Electrical panel',
    name: 'Electrical',
    whereExample: 'Basement, far wall of the utility room',
    notesExample: 'The main switch is at the top. The list inside the door says what each breaker does.',
  },
  hvac: {
    label: 'Heating and cooling',
    name: 'HVAC',
    whereExample: 'Basement utility room, left of the door',
    notesExample: 'The red switch on the wall turns the furnace off.',
  },
  alarm: {
    // "Security" on purpose: someone hearing a smoke alarm must not go looking for this one.
    label: 'Security alarm keypad',
    name: 'Alarm',
    whereExample: 'Coat closet, first door on the right',
    notesExample: 'The alarm company’s number is on the sticker below it.',
  },
  other: {
    label: '',
    name: 'Something else',
    whereExample: 'Kitchen, right of the back door',
    notesExample: 'Anything worth knowing once they are standing there.',
  },
}

/** Common extras, offered with one tap. They are all of kind "other". */
export const EXTRA_LABELS = ['Water heater', 'Sprinkler shutoff', 'Sump pump', 'Fire extinguisher', 'Attic access'] as const
