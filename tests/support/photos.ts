import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** A place that must never reach storage: the test photos claim to be taken here. */
const GPS = { north: [48, 51, 29], east: [2, 17, 40] }
export const CAMERA = 'Test Phone 9'

interface CameraDetails {
  taken?: Date
  /** 1 is upright; 6 is how a phone held upright saves a sideways picture. */
  orientation?: 1 | 3 | 6 | 8
}

/** One of the example home's pictures. */
export function examplePhoto(name: string, size: 'small' | 'full' = 'full'): Uint8Array {
  return new Uint8Array(readFileSync(join(process.cwd(), 'public/s/demo/p', name, `${size}.jpg`)))
}

/** Adds camera details to a JPEG the way a phone does: when, where, which way up and with what. */
export function withCameraDetails(jpeg: Uint8Array, { taken = new Date(), orientation = 1 }: CameraDetails = {}): Uint8Array {
  const segment = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff(taken, orientation)])
  const header = Buffer.from([0xff, 0xe1, 0, 0])
  header.writeUInt16BE(segment.length + 2, 2)
  return new Uint8Array(Buffer.concat([jpeg.subarray(0, 2), header, segment, jpeg.subarray(2)]))
}

type Entry = { tag: number; type: number; count: number; data: Buffer }

const ascii = (tag: number, text: string): Entry => ({ tag, type: 2, count: text.length + 1, data: Buffer.from(`${text}\0`, 'latin1') })
const short = (tag: number, value: number): Entry => ({ tag, type: 3, count: 1, data: Buffer.from([value & 255, value >> 8, 0, 0]) })
const degrees = (tag: number, parts: number[]): Entry => {
  const data = Buffer.alloc(24)
  parts.forEach((part, i) => (data.writeUInt32LE(part, i * 8), data.writeUInt32LE(1, i * 8 + 4)))
  return { tag, type: 5, count: 3, data }
}

function tiff(taken: Date, orientation: number): Buffer {
  const two = (n: number) => String(n).padStart(2, '0')
  const stamp = `${taken.getFullYear()}:${two(taken.getMonth() + 1)}:${two(taken.getDate())} ${two(taken.getHours())}:${two(taken.getMinutes())}:${two(taken.getSeconds())}`
  const main = [ascii(0x0110, CAMERA), short(0x0112, orientation)]
  const exif = [ascii(0x9003, stamp)]
  const gps = [ascii(0x0001, 'N'), degrees(0x0002, GPS.north), ascii(0x0003, 'E'), degrees(0x0004, GPS.east)]

  const start = 8
  const pointer = (tag: number, to: number): Entry => {
    const data = Buffer.alloc(4)
    data.writeUInt32LE(to)
    return { tag, type: 4, count: 1, data }
  }
  const mainSize = directory([...main, pointer(0x8769, 0), pointer(0x8825, 0)], 0).length
  const exifAt = start + mainSize
  const gpsAt = exifAt + directory(exif, 0).length
  const header = Buffer.from([0x49, 0x49, 42, 0, start, 0, 0, 0])
  return Buffer.concat([
    header,
    directory([...main, pointer(0x8769, exifAt), pointer(0x8825, gpsAt)], start),
    directory(exif, exifAt),
    directory(gps, gpsAt),
  ])
}

/** One TIFF directory, with the values that don't fit in an entry after it. */
function directory(entries: Entry[], at: number): Buffer {
  const head = Buffer.alloc(2 + entries.length * 12 + 4)
  head.writeUInt16LE(entries.length)
  const extra: Buffer[] = []
  let free = at + head.length
  entries.forEach(({ tag, type, count, data }, i) => {
    const entry = 2 + i * 12
    head.writeUInt16LE(tag, entry)
    head.writeUInt16LE(type, entry + 2)
    head.writeUInt32LE(count, entry + 4)
    if (data.length <= 4) return void data.copy(head, entry + 8)
    head.writeUInt32LE(free, entry + 8)
    extra.push(data)
    free += data.length
  })
  return Buffer.concat([head, ...extra])
}
