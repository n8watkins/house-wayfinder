import { describe, expect, it } from 'vitest'
import { cleanJpeg } from '@/lib/jpeg'
import { CAMERA, examplePhoto, withCameraDetails } from '../support/photos'

const plain = examplePhoto('front')
const has = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text)

describe('cleaning a photo', () => {
  it('keeps the picture and drops where, when and with what it was taken', () => {
    const phone = withCameraDetails(plain)
    expect(has(phone, 'Exif')).toBe(true)
    expect(has(phone, CAMERA)).toBe(true)
    const clean = cleanJpeg(phone)!
    expect(has(clean.bytes, 'Exif')).toBe(false)
    expect(has(clean.bytes, CAMERA)).toBe(false)
    expect(clean.bytes).toEqual(cleanJpeg(plain)!.bytes)
  })

  it('drops comments and anything hidden after the end', () => {
    const comment = Buffer.concat([Buffer.from([0xff, 0xfe, 0, 8]), Buffer.from('SECRET')])
    const dressed = new Uint8Array(Buffer.concat([plain.subarray(0, 2), comment, plain.subarray(2), Buffer.from('SECRET')]))
    expect(has(cleanJpeg(dressed)!.bytes, 'SECRET')).toBe(false)
  })

  it('refuses what is not a JPEG, is cut short or is too large', () => {
    expect(cleanJpeg(new TextEncoder().encode('<svg onload="alert(1)">'.repeat(20)))).toBeNull()
    expect(cleanJpeg(new Uint8Array(4000))).toBeNull()
    expect(cleanJpeg(plain.subarray(0, plain.length / 2))).toBeNull()
    expect(cleanJpeg(plain, 480)).toBeNull()
    expect(cleanJpeg(new Uint8Array())).toBeNull()
  })

  it('never throws or hangs on damaged files', () => {
    for (let i = 0; i < 400; i++) {
      const damaged = plain.slice(0, 6000)
      damaged[(i * 37) % 700] = (i * 91) % 256
      expect(() => cleanJpeg(damaged)).not.toThrow()
    }
  })
})
