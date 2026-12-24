import { describe, expect, it } from 'vitest'
import { codeMessage, findCode } from '@/lib/guard'

/** [what someone typed, what the box is about] */
type Phrase = string | [text: string, about: string]
const spread = (phrases: Phrase[]) => phrases.map((phrase) => (typeof phrase === 'string' ? ([phrase, ''] as const) : phrase))

/** Codes, written every way people write them. Add each one that slips through. */
const REFUSED: Phrase[] = [
  // Named
  'Alarm code is 4821', 'alarm code: 48 21', 'PIN 1234#', 'The code is 0000', 'Door code 7734', 'gate code is 1987', 'Garage code = 3391',
  'doorcode 551177', 'alarm pin is 90210', 'gate code 5125550148', 'Master code 1234, guest code 5678', 'Code: BLUE42', 'code 77-13',
  'passcode 4 8 2 1', 'Security code is one nine eight four', 'pin number 2290', 'pin#8831', 'Disarm code: 1987', '4821 is the gate code',
  'The door code is the house number, 5520', 'Code for the side gate: 0915',
  // A place and a number
  'front door 7734', 'Gate: 1492', 'Garage keypad 5580, then press enter', 'Lockbox 0420', 'Lockbox on the railing opens with 8080',
  'Key box by the hose bib, 7-7-1-2', 'Keyless entry: 662014', '4417 - garage', 'Entry 4412', 'side door is 4417', 'Schlage deadbolt 335577',
  'Bob, gate 4821', 'Keypad is left of the door. 4821 turns it off.', 'Alarm goes off after 30 seconds, 1379 to stop it', 'alarm: 4821 then pound',
  'Four eight two one opens the garage', 'code is four eight two one', '４８２１ on the alarm',
  // What to press
  'Punch in 9-1-7-3 and wait for the beep', 'Enter 4821 in the keypad', 'Type 1987 then open the door', 'press 1 2 3 4', 'Press 1-3-7-9 to disarm',
  'Type 9 9 1 2 on the pad', 'Punch 5531', 'Enter 0000', 'To get in use 4417', 'Use 4821 for the side door', 'Disarm with 4821 star',
  '4821#', '*4821', '#4821 opens the gate', 'Gate opens with 2580#', 'Hit * then 4410',
  // Dials
  'lock box combo 4-8-2-1', 'Safe combination 12-24-36', 'Safe: right 12, left 24, right 8', 'R12 L24 R8', 'Dial 12 34 56 on the padlock',
  'Turn the padlock to 08-31-17', 'Safe is 45 12 33', 'Combo lock: 3 right to 22, left to 14, right to 9',
  // Wi-Fi and passwords
  'Wi-Fi password is Sunshine', 'wifi: Juniper2024', 'WiFi pw: tr33house!', 'Password: maple-street', 'password is hunter2', 'Passcode is moose',
  'Network JuniperGuest, password Trailhead22', 'wifi password: lakehouse', 'Wi-Fi: SummitGuest / bluebird77',
  // Nobody can tell this from a code. The message says how to write it: "model 6160".
  'Honeywell 6160 keypad',
  // A bare number, where the box says the rest
  '4821', ['4821 to turn it off', 'Alarm Security alarm keypad'], ['Try 48 21 first', 'other Side gate lockbox'],
]

/** Ordinary directions with numbers in them. Add each one that is refused by mistake. */
const ALLOWED: Phrase[] = [
  'breaker 14', 'Breaker #14 is the well pump', 'breakers 1, 2, 3 and 4 are the kitchen', 'Turn off breakers 12, 14 and 16', 'Sub-panel 2, breaker 9 and 11',
  'Breaker 200A main in the detached garage', 'Main breaker is at the top, marked 200', '200 amp panel in the garage', 'Label says 100A main',
  '24 inch pipe', 'Brass gate valve, 3/4 inch, about 4 ft up', '2-1/2 inch pipe, 120 psi', 'Main shutoff is 18 inches left of the hose bib',
  'Garage door is 16 ft wide', 'The door is 80 inches tall', 'Keep 3 feet clear, door swings out', 'Panel is 24 x 36 inches, gray door',
  'Code requires 36 inches clear in front', '1200 gallon tank by the gate', 'pinhole leak 1200 ft', 'Well pressure should read 40 to 60 psi',
  'Second gate, 100 yards past the barn', 'Septic tank lid 12 ft from the gate', 'Lift the lid, reach in 2 ft', 'Water comes in from the street, 1 inch copper',
  'built 1987', 'Garage built 1987', 'Panel installed in 2019', 'Alarm panel installed 2019', 'House was remodeled in 2004, door moved', 'Garage was added 1994',
  'Installed to 2021 code', 'Serviced 12/24/2026', 'Water heater is a 75 gallon Rheem from 2018', 'Fire extinguisher under the sink, inspected 2025',
  'meter 0045123', 'Water meter number 0045123, behind the garage', 'It is safe to close. Meter 0045123', 'Gas meter 0098812 is outside by the gate',
  'Meter 88 at the end of the row', 'Model HX4821 water heater', 'Water heater model 4821-B, serial 00482113', 'Honeywell model 6160 keypad',
  'Alarm panel is a Honeywell Vista 20P', 'Gate motor is a LiftMaster LA400', 'HVAC filters are 20x25x1', 'Furnace filter size 16 25 1 by the door',
  'Look for the tag 1042 on the valve', 'Error code E4 means low water', 'Error code 4821 means low pressure',
  '3rd door on the left', 'Go through the garage, 2nd door on the right', '2nd door on the left past the 3 windows', 'Front door is the blue one, up 4 stairs',
  'Go through the garage and down 12 steps', 'Go left 10 steps, right 5 steps, left 3 steps', 'Upstairs, door 2 of 3', 'Open the door marked 3',
  'Zone 4 is the hall', 'Room 204, door on the left', 'Second floor, room 12', 'Unit 1204, front door', 'Lot 1204 is next door', 'Steps 1, 2, 3',
  'Shuts off floors 1 and 2', 'Sprinkler controller, stations 1-8', 'Pin 3 on the plan', 'PIN valve on tank', 'Valve is in 2 pieces',
  'press the 2 buttons', 'Press both buttons for 10 seconds', 'Press 1 button', 'Hold for 5 seconds until it clicks', 'Turn the wheel 12 times',
  'Turn the valve a quarter turn clockwise', 'Valve handle turns 90 degrees', 'Pull handle toward you 1/4 turn', 'Turn key a quarter turn',
  'Close 1st valve, then 2nd valve, then 3rd valve by the gate', 'Use the 5/16 wrench on the hook', 'Gas shutoff needs a 12 inch wrench, kept on the nail',
  'Combination wrench on the hook', 'Use a 10-in-1 screwdriver', 'Type K copper pipe', 'Panel cover has 6 screws', 'Thermostat set to 68 degrees',
  'Call 512-555-0148 for the gate code', 'For the alarm code, call (512) 555-0148', 'Alarm company: 800-555-0199', 'Dial 911 if you smell gas',
  'Ask the manager for the code', 'Door code: ask Sam', 'The code is not on this map', 'Password is with the manager', 'No code needed',
  'Open the lockbox with the key from the manager', 'Wi-Fi router is on the shelf', 'The keypad has 4 buttons', 'Do not touch the keypad',
  'If the alarm sounds, call Dana', 'The alarm will beep for 30 seconds', 'Gate is locked after 9:00 pm', 'Front door is unlocked 9 to 5',
  'Press the reset button on the GFCI outlet', 'Press and hold the red button, then lift', 'Enter through the side door', 'Push the door hard, it sticks',
  'The lock sticks. Push hard.', 'Safe to turn by hand', 'Septic alarm box, red light, on the north wall', 'Garage door opener button is inside on the right',
  'Door between the kitchen and the laundry', 'House sleeps 14, 6 bedrooms, 4500 sq ft', 'Sam from Ace Plumbing', 'Sam, plumber, Tuesday', 'Juniper House',
  ['Zone 4 is the hall. Beeps for 30 seconds.', 'Alarm Security alarm keypad'], ['Left of the front door, about 5 ft up', 'Alarm Security alarm keypad'],
]

describe('the code guard', () => {
  it.each(spread(REFUSED))('refuses “%s”', (text, about) => {
    expect(findCode(text, about)).not.toBeNull()
  })

  it.each(spread(ALLOWED))('allows “%s”', (text, about) => {
    expect(findCode(text, about)).toBeNull()
  })

  it('shows back the part that looks like a code', () => {
    const hit = findCode('Lift the flap. Alarm code is 4821, then wait.')
    expect(hit?.found).toBe('4821')
    expect(codeMessage(hit!.found)).toContain('“4821”')
  })

  it('answers quickly whatever is typed', () => {
    const awkward = ['1 ', 'door ', 'code ', 'one ', 'left 1 ', 'enter a ', '4821 then ', 'wifi / ', 'password is ', '1-', 'x1', '1.']
    for (const piece of awkward) {
      const started = performance.now()
      findCode(`${piece.repeat(Math.ceil(2800 / piece.length))}!`)
      expect(performance.now() - started, piece).toBeLessThan(500)
    }
  })
})
