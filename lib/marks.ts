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

/** A utility marking flag planted on a floor plan. It leans away from the edges. */
export function flagShape(image: Size, at: Point) {
  const u = Math.max(image.width, image.height) / 100
  const [x, y] = [at.x * image.width, at.y * image.height]
  const [w, h] = [11 * u, 8.4 * u]
  const left = x + 13 * u > image.width
  const down = y - 14 * u < 0
  const flagX = left ? x - w : x
  const flagY = down ? y + 5 * u : y - 13 * u
  const scale = (6.4 * u) / 24
  return {
    pole: { x: round(x), y1: round(y), y2: round(down ? flagY + h : flagY), line: round(0.7 * u) },
    flag: { x: round(flagX), y: round(flagY), width: round(w), height: round(h), line: round(0.45 * u) },
    icon: `translate(${round(flagX + (w - 24 * scale) / 2)} ${round(flagY + (h - 24 * scale) / 2)}) scale(${Math.round(scale * 1000) / 1000})`,
    dot: { cx: round(x), cy: round(y), r: round(1.5 * u), line: round(0.8 * u) },
  }
}
