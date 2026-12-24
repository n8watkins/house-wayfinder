import { PHOTO } from '../limits'

export interface PreparedPhoto {
  small: Blob
  full: Blob
  width: number
  height: number
  /** When the camera took it, if the file says. */
  takenAt: number | null
}

/**
 * Turns a file from the phone into the two sizes we store. Drawing it again
 * turns it the right way up and leaves its metadata behind, GPS position
 * included. One at a time: a dozen 48-megapixel photos opened together can
 * crash the page.
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const takenAt = await captureTime(file).catch(() => null)
  const picture = await decode(file)
  try {
    const full = await draw(picture, PHOTO.full, 0.8)
    const small = await draw(picture, PHOTO.small, 0.7)
    return { small: small.blob, full: full.blob, width: full.width, height: full.height, takenAt }
  } finally {
    if ('close' in picture) picture.close()
  }
}

/** The same photo, turned a quarter to the right. */
export async function rotatePhoto(blob: Blob): Promise<PreparedPhoto> {
  const picture = await decode(blob)
  const full = await draw(picture, PHOTO.full, 0.85, true)
  const small = await draw(picture, PHOTO.small, 0.75, true)
  return { small: small.blob, full: full.blob, width: full.width, height: full.height, takenAt: null }
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    // Some browsers open a type (HEIC, for one) only through an <img>.
    const image = new Image()
    const url = URL.createObjectURL(file)
    try {
      image.src = url
      await image.decode()
      return image
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

async function draw(picture: ImageBitmap | HTMLImageElement, longest: number, quality: number, turn = false) {
  const [w, h] = 'naturalWidth' in picture ? [picture.naturalWidth, picture.naturalHeight] : [picture.width, picture.height]
  const scale = Math.min(1, longest / Math.max(w, h))
  const [width, height] = [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))]
  const canvas = document.createElement('canvas')
  canvas.width = turn ? height : width
  canvas.height = turn ? width : height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot draw photos')
  context.imageSmoothingQuality = 'high'
  // A see-through sketch would otherwise turn black as a JPEG.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  if (turn) {
    context.translate(height, 0)
    context.rotate(Math.PI / 2)
  }
  context.drawImage(picture, 0, 0, width, height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
  if (!blob) throw new Error('This photo could not be made smaller')
  const size = { blob, width: canvas.width, height: canvas.height }
  canvas.width = canvas.height = 0 // Safari holds on to canvas memory otherwise
  return size
}

/** Reads the time a photo was taken (EXIF DateTimeOriginal) from a JPEG. */
export async function captureTime(file: Blob): Promise<number | null> {
  const view = new DataView(await file.slice(0, 256 * 1024).arrayBuffer())
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null
  let at = 2
  while (at + 10 < view.byteLength && view.getUint8(at) === 0xff) {
    const marker = view.getUint8(at + 1)
    if (marker === 0xda) return null
    const isExif = marker === 0xe1 && view.getUint32(at + 4) === 0x45786966 // "Exif"
    if (isExif) return exifTime(view, at + 10)
    at += 2 + view.getUint16(at + 2)
  }
  return null
}

function exifTime(view: DataView, start: number): number | null {
  const little = view.getUint16(start) === 0x4949
  const find = (directory: number, wanted: number): number | null => {
    const entries = view.getUint16(directory, little)
    for (let i = 0; i < entries; i++) {
      const entry = directory + 2 + i * 12
      if (view.getUint16(entry, little) === wanted) return start + view.getUint32(entry + 8, little)
    }
    return null
  }
  const exif = find(start + view.getUint32(start + 4, little), 0x8769)
  const taken = exif === null ? null : find(exif, 0x9003)
  if (taken === null) return null
  const text = Array.from({ length: 19 }, (_, i) => String.fromCharCode(view.getUint8(taken + i))).join('')
  const parts = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(text)
  if (!parts) return null
  const [year, month, day, hour, minute, second] = parts.slice(1).map(Number) as [number, number, number, number, number, number]
  const time = new Date(year, month - 1, day, hour, minute, second).getTime()
  return time > 0 ? time : null
}
