import type { Point } from './model'

/**
 * The shapes drawn on photos and plans, in the image's own pixels. The share
 * page and the editor both draw from these, so a manager sees exactly what the
 * person holding the phone will see.
 */
interface Size {
  width: number
  height: number
}

/**
 * A pin on the map that opens the page. Big enough for a finger on the
 * narrowest phone, whatever the size of the picture. The name goes below it,
 * or above it at the bottom edge, and stays inside at the sides.
 */
export function pinShape(image: Size, at: Point, isShutoff: boolean) {
  const u = image.width / 100
  const r = (isShutoff ? 5.8 : 4.6) * u
  const [x, y] = [at.x, at.y].map((part, i) => {
    const size = i === 0 ? image.width : image.height
    return Math.min(Math.max(part * size, r + u), size - r - u)
  }) as [number, number]
  const scale = (r * 1.15) / 24
  const isLow = y + r + 6 * u > image.height
  return {
    cx: round(x),
    cy: round(y),
    r: round(r),
    edge: round(1.6 * u),
    line: round(0.7 * u),
    icon: `translate(${round(x - 12 * scale)} ${round(y - 12 * scale)}) scale(${Math.round(scale * 1000) / 1000})`,
    name: { x: round(x), y: round(isLow ? y - r - 1.8 * u : y + r + 4.6 * u), size: round(4.2 * u), line: round(1.3 * u), anchor: at.x < 0.12 ? 'start' : at.x > 0.88 ? 'end' : 'middle' },
  }
}

const round = (n: number) => Math.round(n * 10) / 10

/** The ring on a route photo, around the exact spot. */
export function ringShape(image: Size, at: Point) {
  const unit = Math.max(image.width, image.height)
  return {
    cx: round(at.x * image.width),
    cy: round(at.y * image.height),
    r: round(unit * 0.08),
    edge: round(unit * 0.022),
    line: round(unit * 0.012),
  }
}

/**
 * A utility marking flag planted on a floor plan. It leans away from the edges.
 * It can stand over the next room, so the spot has the same ring as on a photo.
 */
export function flagShape(image: Size, at: Point) {
  const u = Math.max(image.width, image.height) / 100
  const [x, y] = [at.x * image.width, at.y * image.height]
  const [w, h] = [11 * u, 8.4 * u]
  const left = x + 13 * u > image.width
  const down = y - 15.5 * u < 0
  const flagX = left ? x - w : x
  const flagY = down ? y + 6.5 * u : y - 14.5 * u
  const scale = (6.4 * u) / 24
  return {
    ring: { r: round(4.6 * u), edge: round(2 * u), line: round(1.1 * u) },
    pole: { x: round(x), y1: round(y), y2: round(down ? flagY + h : flagY), line: round(0.7 * u) },
    flag: { x: round(flagX), y: round(flagY), width: round(w), height: round(h), line: round(0.45 * u) },
    icon: `translate(${round(flagX + (w - 24 * scale) / 2)} ${round(flagY + (h - 24 * scale) / 2)}) scale(${Math.round(scale * 1000) / 1000})`,
    dot: { cx: round(x), cy: round(y), r: round(1.5 * u), line: round(0.8 * u) },
  }
}
