import type { Place, Point, Property, Step } from '../lib/model'

/**
 * Juniper House: a made-up home for the demo, so no real address is ever shown.
 * The photos are computer renderings and the plans were drawn from the same
 * model, so every route really does lead where it says. The phone number is
 * from the range kept free for fiction.
 *
 * Photo ids here are the file names in public/s/demo/p/. When a manager adds
 * the example to their own homes, they get ids of their own
 * (lib/server/example.ts).
 */
const PHOTO_SIZE = { width: 960, height: 720 }
const ROUTE_PHOTOS = [
  'front', 'hall', 'hall-stairs', 'closet', 'keypad', 'laundry-door', 'laundry', 'valve', 'stairs', 'lower-hall',
  'utility', 'panel', 'furnace', 'furnace-switch', 'kitchen', 'extinguisher', 'path', 'gate', 'side-yard', 'gas-meter',
]

const at = (x: number, y: number): Point => ({ x, y })
const step = (text: string, photoId: string, mark: Point | null = null): Omit<Step, 'id'> => ({ text, photoId, mark })

function place(id: string, values: Omit<Place, 'id' | 'absent' | 'rev' | 'steps'> & { steps: Omit<Step, 'id'>[] }): Place {
  return { id, absent: false, rev: 1, ...values, steps: values.steps.map((s, i) => ({ id: `${id}-${i + 1}`, ...s })) }
}

/** The first part of every route to the lower level. */
const DOWNSTAIRS = [
  step('Go in. Pass the closet right beside you, then take the wooden door on the right.', 'hall-stairs', at(0.545, 0.537)),
  step('Go down the stairs. At the bottom, turn left.', 'stairs'),
  step('Walk to the end of the lower hall, into the utility room.', 'lower-hall', at(0.497, 0.505)),
]

export const JUNIPER_HOUSE: Property = {
  id: 'demo',
  name: 'Juniper House (a made-up example)',
  contactName: 'Dana',
  contactPhone: '(505) 555-0148',
  frontText: 'Start at the front door: the green one under the white porch.',
  frontPhotoId: 'front',
  photos: [
    ...ROUTE_PHOTOS.map((id) => ({ id, ...PHOTO_SIZE, takenAt: null })),
    { id: 'plan-main', width: 1280, height: 1045, takenAt: null },
    { id: 'plan-lower', width: 1280, height: 1533, takenAt: null },
    { id: 'plan-outside', width: 1280, height: 1080, takenAt: null },
  ],
  floors: [
    { id: 'main', name: 'Main floor', photoId: 'plan-main' },
    { id: 'lower', name: 'Lower level', photoId: 'plan-lower' },
    { id: 'outside', name: 'Outside', photoId: 'plan-outside' },
  ],
  places: [
    place('water', {
      kind: 'water',
      label: 'Water shutoff',
      where: 'Laundry room, low white cupboard left of the washer',
      steps: [
        step('Go in. Walk down the hall, past the closet and the wooden door. Take the next door on the right.', 'hall', at(0.594, 0.518)),
        step('Go through that door, into the blue laundry room.', 'laundry-door', at(0.424, 0.548)),
        step('Open the low white cupboard, left of the two machines.', 'laundry', at(0.344, 0.578)),
        step('Look for the red lever on the thicker copper pipe.', 'valve', at(0.503, 0.481)),
      ],
      notes: 'Turn the red lever a quarter turn, until it sits across the pipe.\nIt shuts off the water to the whole house.',
      pin: { floorId: 'main', x: 0.75, y: 0.3801 },
    }),
    place('gas', {
      kind: 'gas',
      label: 'Gas shutoff',
      where: 'Outside, right side of the house, on the pipe left of the meter. Bring a wrench.',
      steps: [
        step('Stay outside. Facing the front door, take the path to your right.', 'path', at(0.525, 0.503)),
        step('Go through the wooden gate at the corner of the house.', 'gate', at(0.506, 0.621)),
        step('Walk past the air conditioner to the gas meter on the wall.', 'side-yard', at(0.487, 0.5)),
        step('The valve is on the pipe left of the meter, near the ground. It has a red tag.', 'gas-meter', at(0.413, 0.649)),
      ],
      notes: 'Turn it a quarter turn with the wrench, until the flat part sits across the pipe.',
      pin: { floorId: 'outside', x: 0.7461, y: 0.3667 },
    }),
    place('electrical', {
      kind: 'electrical',
      label: 'Electrical panel',
      where: 'Lower level, utility room, on the far wall',
      steps: [
        ...DOWNSTAIRS,
        step('The panel is straight ahead, on the far wall.', 'utility', at(0.507, 0.437)),
        step('This is the grey panel. Open its door if it is shut. The main switch is at the top.', 'panel', at(0.478, 0.273)),
      ],
      notes: 'The main switch is the one on its own at the top. Set it to OFF and the whole house is off.\nThe list inside the door says what the others do.',
      pin: { floorId: 'lower', x: 0.593, y: 0.0728 },
    }),
    place('hvac', {
      kind: 'hvac',
      label: 'Heating and cooling',
      where: 'Lower level, utility room, left corner',
      steps: [
        ...DOWNSTAIRS,
        step('The furnace is the blue cabinet in the left corner.', 'furnace', at(0.366, 0.546)),
        step('The red switch on the wall beside it turns it off.', 'furnace-switch', at(0.519, 0.495)),
      ],
      notes: 'The air conditioner is outside, just past the gate on the right side of the house.',
      pin: { floorId: 'lower', x: 0.4535, y: 0.0728 },
    }),
    place('alarm', {
      kind: 'alarm',
      label: 'Security alarm keypad',
      where: 'Coat closet, first door on the right',
      steps: [
        step('Go in. The coat closet is right beside you, the first door on the right.', 'closet', at(0.53, 0.43)),
        step('The keypad is on the back wall of the closet.', 'keypad', at(0.51, 0.49)),
      ],
      notes: 'Call Dana before you use it. The code is never written here.',
      pin: { floorId: 'main', x: 0.6264, y: 0.7589 },
    }),
    place('extinguisher', {
      kind: 'other',
      label: 'Fire extinguisher',
      where: 'Kitchen wall, right of the back door',
      steps: [
        step('Go in. Walk straight down the hall to the kitchen.', 'hall', at(0.44, 0.47)),
        step('It hangs on the far wall, right of the back door.', 'kitchen', at(0.534, 0.477)),
        step('Lift it straight up off its hook.', 'extinguisher', at(0.522, 0.544)),
      ],
      notes: '',
      pin: { floorId: 'main', x: 0.4454, y: 0.0774 },
    }),
    place('heater', {
      kind: 'other',
      label: 'Water heater',
      where: 'Lower level, utility room, right corner',
      steps: [...DOWNSTAIRS, step('The water heater is the tall white tank in the right corner.', 'utility', at(0.81, 0.62))],
      notes: '',
      pin: { floorId: 'lower', x: 0.7849, y: 0.1117 },
    }),
  ],
}
