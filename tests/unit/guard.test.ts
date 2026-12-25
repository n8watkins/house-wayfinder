import { describe, expect, it } from 'vitest'
import { codeMessage, findCode, withoutCode } from '@/lib/guard'
import { CODES, ORDINARY } from './guard-phrases'

const WATER = 'Water Water shutoff'

describe('the code guard', () => {
  it.each(Object.entries(CODES))('refuses codes about: %s', (about, phrases) => {
    expect(phrases.filter((text) => findCode(text, about) === null)).toEqual([])
  })

  it.each(Object.entries(ORDINARY))('allows ordinary text about: %s', (about, phrases) => {
    expect(phrases.flatMap((text) => findCode(text, about) ?? [])).toEqual([])
  })

  it('shows back the part that looks like a code, and takes its own advice', () => {
    const hit = findCode('Lift the flap. Alarm code is 4821, then wait.')
    expect(hit?.found).toBe('4821')
    const message = codeMessage(hit!.found)
    expect(message).toContain('“4821”')
    for (const advice of ['meter 1042', 'house number 1042', 'model 1042']) {
      expect(message).toContain(`“${advice}”`)
      for (const about of [WATER, 'front door', 'Alarm Security alarm keypad']) expect(findCode(advice, about)).toBeNull()
    }
  })

  it('refuses a number as soon as it could be a code, not once the word for it follows', () => {
    expect(findCode('4821', WATER)).not.toBeNull()
    expect(findCode('4821 is the', WATER)).not.toBeNull()
    expect(findCode('Then 4821 for the', WATER)).not.toBeNull()
  })

  it.each([
    ['Close it slowly. Side door code is 4821. Then call Dana.', 'Close it slowly. Then call Dana.'],
    ['Breaker 14. Door code 4821', 'Breaker 14.'],
    ['It is 1987. That is the gate code.', 'That is the gate code.'],
    ['Let yourself in with 4821. The door locks behind you.', 'The door locks behind you.'],
    ['Go round the back.\n4821 opens it.\nPush hard.', 'Go round the back.\nPush hard.'],
    ['Take the 3rd door. Code 4821.', 'Take the 3rd door.'],
    ['Garage, back wall, left of the door, 1450', 'Garage, back wall, left of the door'],
    ['Code is 4.8.2.1', 'Code is'],
    ['Code is 48.21', 'Code is'],
    ['The code is four eight two one', ''],
    ['The wifi password. It is sunshine.', 'The wifi password.'],
    ['Wifi JuniperGuest, porchlight22', 'Wifi JuniperGuest'],
    ['Wifi: Sunflower2024', 'Wifi'],
  ])('keeps no part of a code from “%s”', (text, kept) => {
    expect(findCode(text, WATER)).not.toBeNull()
    expect(withoutCode(text, WATER)).toBe(kept)
  })

  it('answers quickly whatever is typed', () => {
    const awkward = [
      '1 ', 'door ', 'code ', 'one ', 'left 1 ', 'enter a ', '4821 then ', 'wifi / ', 'password is ', 'password for a ', 'a', 'model a', 'meter is ',
      '1-', 'x1', '1.', '1 and 1 ', "dana's ", '12-14 ', 'wifi: a/', '\n', '1\n', 'last four of ', 'code the ', '9', 'say A', 'lockbox on the ',
      'lockbox by the meter ', '12 left ', '-4821-', 'pass: ', 'phone, last ',
    ]
    for (const about of [WATER, 'Electrical Electrical panel', 'Alarm Security alarm keypad']) {
      for (const piece of awkward) {
        const started = performance.now()
        findCode(`${piece.repeat(Math.ceil(2800 / piece.length))}!`, about)
        expect(performance.now() - started, piece).toBeLessThan(500)
      }
    }
  })
})
