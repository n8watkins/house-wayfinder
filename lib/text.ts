/**
 * Cleans what a person typed or pasted, before it is stored. Control
 * characters and the invisible ones that reorder text go, so a label can't
 * show as something else on the share page; runs of spaces become one.
 */
const INVISIBLE = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g

/** One line. */
export function cleanLine(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').replace(INVISIBLE, '').trim()
}

/** Several lines, with no empty ones at the ends and never two empty ones in a row. */
export function cleanLines(value: string): string {
  return value
    .normalize('NFC')
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(INVISIBLE, '')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** A phone number people can tap to call: 7 to 15 digits, however it is written. */
export function isPhone(value: string): boolean {
  const digits = value.replace(/(?:x|ext\.?).*$/i, '').replace(/\D/g, '').length
  // Contacts apps have their own hyphens.
  return /^\+?[\d\s().\u2010-\u2015-]{7,20}(?:\s?(?:x|ext\.?)\s?\d{1,6})?$/i.test(value) && digits >= 7 && digits <= 15
}
