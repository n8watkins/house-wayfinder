'use client'

import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import type { Photo, Point } from '@/lib/model'

const ARROWS: Record<string, [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

const MIDDLE: Point = { x: 0.5, y: 0.5 }

/** Moves a mark by a share of the picture, and keeps it on the picture. */
export function moved(at: Point | null, x: number, y: number): Point {
  const keep = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 10_000) / 10_000
  const from = at ?? MIDDLE
  return { x: keep(from.x + x), y: keep(from.y + y) }
}

interface MarkableProps {
  photo: Photo
  picture: ReactNode
  /** Says what a tap does, for someone who can't see the picture. */
  label: string
  /** What the mark is called: "Circle" or "Pin". */
  name: string
  autoFocus?: boolean
  mark: Point | null
  onMark: (at: Point) => void
  children: ReactNode
}

/** A picture that takes one mark: tap the spot, or move it with the arrow keys. `children` draws what is on it. */
export function Markable({ photo, picture, label, name, autoFocus, mark, onMark, children }: MarkableProps) {
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    // Enter and Space also "click", with no position: start in the middle.
    if (event.detail === 0) return onMark(mark ?? MIDDLE)
    const box = event.currentTarget.getBoundingClientRect()
    onMark(moved({ x: 0, y: 0 }, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height))
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key]
    if (!arrow) return
    event.preventDefault()
    const by = event.shiftKey ? 0.1 : 0.02
    onMark(moved(mark, arrow[0] * by, arrow[1] * by))
  }

  return (
    <>
      <button type="button" className="markable" aria-label={label} autoFocus={autoFocus} onClick={onClick} onKeyDown={onKeyDown}>
        {picture}
        {/* It has the photo's exact shape, so nothing jumps, and a tap is right, before the picture arrives. */}
        <svg viewBox={`0 0 ${photo.width} ${photo.height}`} aria-hidden="true">
          {children}
        </svg>
      </button>
      <p className="unseen" aria-live="polite">
        {mark && `${name} at ${Math.round(mark.x * 100)} percent across, ${Math.round(mark.y * 100)} percent down`}
      </p>
    </>
  )
}
