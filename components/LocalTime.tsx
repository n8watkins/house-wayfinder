'use client'

import { useSyncExternalStore } from 'react'

const never = () => () => {}

/** Whether this is running in the browser yet, and not in the server's first draft of the page. */
export const useInBrowser = () => useSyncExternalStore(never, () => true, () => false)

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** "Dec 31", or "Dec 31, 2027" when it isn't this year. */
export function shortDate(time: number): string {
  const date = new Date(time)
  const thisYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: thisYear ? undefined : 'numeric' })
}

const clock = (time: number) => new Date(time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** A moment in the reader's own time zone, which the server doesn't know: "Dec 31", or "Dec 31 at 4:05 PM" with the clock. */
export function LocalTime({ time, withClock }: { time: number; withClock?: boolean }) {
  const inBrowser = useInBrowser()
  const iso = new Date(time).toISOString()
  const words = () => {
    if (!withClock) return shortDate(time)
    return `${sameDay(new Date(time), new Date()) ? 'today' : shortDate(time)} at ${clock(time)}`
  }
  return <time dateTime={iso}>{inBrowser ? words() : iso.slice(0, 10)}</time>
}
