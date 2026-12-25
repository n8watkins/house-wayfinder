import type { Kind } from './kinds'

/**
 * Fixed safety lines on the share page. A manager can't edit or remove them,
 * and their notes appear below them.
 *
 * These are plain-language paraphrases of US guidance (they say 911), not
 * quotations. Sources, read in December 2026:
 * - gas: puc.pa.gov/pipeline-safety/gas-emergencies, ready.gov/safety-skills,
 *   socalgas.com "Shut off natural gas", sdge.com "Emergency shut-off"
 * - electrical: ready.gov/floods, ready.gov/safety-skills (small breakers
 *   first), cdc.gov "Reentering your flooded home"
 * - water: wsscwater.com "Locating and operating your main",
 *   we-energies.com/safety/flood
 * - carbon monoxide: cpsc.gov Carbon Monoxide Questions and Answers
 *
 * Sources disagree about opening windows and about which way a gas valve
 * turns, so neither is mentioned. Keep it that way, and keep "leave" ahead of
 * anything about a valve.
 */
interface SafetyLines {
  /** Before the route starts. */
  before: string[]
  /** At the place itself, under the manager's notes. */
  there: string[]
}

export const SAFETY: Record<Kind, SafetyLines> = {
  water: {
    before: ['Water near outlets, cords or the electrical panel? Stay out of it and call the electric company.'],
    there: [
      'Lever handle: turn it until it sits across the pipe. Round handle: turn it clockwise until it stops.',
      'Turn it slowly. Then open a sink tap to check that the water has stopped.',
    ],
  },
  gas: {
    before: [
      'If you smell gas or hear hissing, leave now. Do not touch switches or use a phone inside.',
      'From well away, call 911 and the gas company. Stay out until they say it is safe.',
    ],
    there: [
      'Close it only if you can reach it from outside and it is safe. It is off when the valve sits across the pipe.',
      'If it is already off, leave it off. Only the gas company or a qualified professional should turn gas back on.',
    ],
  },
  electrical: {
    before: [
      'If the floor or the panel is wet, do not touch it. Stay out of the water and call the electric company.',
      'If the panel is hot, buzzing or smells burnt, stay back and call 911.',
    ],
    there: ['Dry floor and a cool panel: turn off the small breakers first, then the main one.'],
  },
  hvac: {
    before: ['If you smell gas, or a carbon monoxide alarm sounds, leave now and call 911 from outside.'],
    there: [],
  },
  alarm: {
    before: ['Smoke or carbon monoxide alarm sounding? Get everyone out and call 911 from outside. This is not that alarm.'],
    there: [],
  },
  other: { before: [], there: [] },
}

/** The lines at the place itself. How a water valve turns is left out once the manager has explained theirs. */
export function linesThere(kind: Kind, notes: string[]): string[] {
  const { there } = SAFETY[kind]
  return kind === 'water' && /\b(lever|handle|wheel|knob|turn)/i.test(notes.join(' ')) ? there.slice(1) : there
}

/** On the gas button itself, so nobody starts a route while standing in gas. */
export const GAS_BUTTON_LINE = 'Smell gas? Leave now. Call 911 from outside.'
