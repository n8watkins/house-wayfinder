import { PHOTO } from './limits'

/**
 * Rebuilds a JPEG from the parts needed to draw it, and nothing else. Phone
 * photos carry GPS positions, dates and device names, so every metadata block
 * (EXIF, XMP, ICC, comments) and anything after the end of the picture is left
 * behind. The browser has already redrawn the photo; this is the server making
 * sure, whatever was sent.
 *
 * Returns null for anything that isn't a plain JPEG within the limits. The
 * picture is never decoded here, so a hostile file can't use up memory.
 */
export function cleanJpeg(
  bytes: Uint8Array,
  maxSide: number = PHOTO.maxSide
): { bytes: Uint8Array<ArrayBuffer>; width: number; height: number } | null {
  const end = bytes.length
  if (end < 128 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null

  const keep: [from: number, to: number][] = [[0, 2]]
  const u16 = (at: number) => (bytes[at]! << 8) | bytes[at + 1]!
  let at = 2
  let width = 0
  let height = 0
  let scans = 0

  while (at + 1 < end) {
    if (bytes[at] !== 0xff) return null
    const start = at
    while (at < end && bytes[at] === 0xff) at++ // fill bytes before a marker
    const marker = bytes[at++]!

    // End of image: whatever follows is dropped.
    if (marker === 0xd9) {
      if (!width || !scans) return null
      keep.push([start, at])
      const out = new Uint8Array(keep.reduce((total, [from, to]) => total + to - from, 0))
      let offset = 0
      for (const [from, to] of keep) {
        out.set(bytes.subarray(from, to), offset)
        offset += to - from
      }
      return { bytes: out, width, height }
    }

    if (at + 2 > end) return null
    const length = u16(at)
    if (length < 2 || at + length > end) return null

    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      // The frame header (baseline, extended or progressive): size and colours.
      const components = bytes[at + 7]
      if (width || length < 11 || bytes[at + 2] !== 8) return null
      height = u16(at + 3)
      width = u16(at + 5)
      if (!width || !height || width > maxSide || height > maxSide) return null
      if (components !== 1 && components !== 3) return null
      keep.push([start, at + length])
    } else if (marker === 0xda) {
      // A scan: its header, then compressed data up to the next real marker.
      if (!width || ++scans > 32) return null
      let next = at + length
      const isData = (i: number) =>
        bytes[i] !== 0xff || bytes[i + 1] === 0 || (bytes[i + 1]! >= 0xd0 && bytes[i + 1]! <= 0xd7)
      while (next + 1 < end && isData(next)) next++
      if (next + 1 >= end) return null
      keep.push([start, next])
      at = next
      continue
    } else if (marker === 0xc4 || marker === 0xdb || marker === 0xdd) {
      // Huffman tables, quantization tables, restart interval.
      keep.push([start, at + length])
    } else if (!(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe) {
      // APPn and comments are dropped; anything else has no place in a photo.
      return null
    }
    at += length
  }
  return null
}
