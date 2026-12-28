'use client'

import { createContext, use, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { useInBrowser } from '@/components/LocalTime'
import { codeMessage, findCode, withoutCode } from '@/lib/guard'
import { cleanLine, isPhone } from '@/lib/text'

/** Says why a text can't be saved, or null if it can. */
type TextCheck = (text: string) => string | null

export const notEmpty =
  (message: string): TextCheck =>
  (text) =>
    text.trim() === '' ? message : null

export const phoneNumber: TextCheck = (text) =>
  text.trim() === '' || isPhone(cleanLine(text)) ? null : 'Finish the phone number, or leave it empty. It is not saved yet.'

/** Told when a box starts and stops holding text that isn't saved. Never told the text. */
export const OnRefused = createContext<(box: string, refused: boolean) => void>(() => {})

type Native = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'about' | 'onChange' | 'value' | 'onKeyDown'>

interface FieldProps extends Native {
  label: ReactNode
  /** Reads the label out loud but doesn't show it, where the page already says it. */
  hideLabel?: boolean
  value: string
  onChange: (value: string) => void
  /** What the text is about, for the code guard. Null for a phone number, which it would take for a code. */
  about?: string | null
  /** Anything else that has to be right. */
  check?: TextCheck
  hint?: ReactNode
  /** Shown in the empty box, and called an example so that nobody takes it for something already filled in. */
  example?: string
  /** Several lines. Otherwise long text still wraps, but Enter means "done". */
  lines?: boolean
  onEnter?: (box: HTMLTextAreaElement) => void
}

/**
 * Every box a manager types in. Text that looks like a code, or that `check`
 * turns down, stays in the box and nowhere else: it isn't saved, not even on
 * this device. The sentences around a code are.
 */
export function Field({ label, hideLabel, value, onChange, about, check, hint, example, lines, onEnter, ...native }: FieldProps) {
  const id = useId()
  const box = useRef<HTMLTextAreaElement>(null)
  const inBrowser = useInBrowser()
  /** What this box last said, and what was there before the edit: also what another device put there since. */
  const own = useRef(value)
  const before = useRef(value)
  useEffect(() => {
    if (value !== own.current) before.current = own.current = value
  }, [value])
  const [typing, setTyping] = useState(false)
  /** The text that can't be saved, and what was kept of it. */
  const [turnedDown, setTurnedDown] = useState<{ text: string; why: string; kept: string } | null>(null)
  // The text is nowhere else, so a change by another device doesn't take it away. It is only told.
  const isChanged = turnedDown !== null && turnedDown.kept.trim() !== value.trim()
  const refused = turnedDown && {
    ...turnedDown,
    why: isChanged ? `${turnedDown.why} Somewhere else this was changed to ${value.trim() === '' ? 'nothing' : `“${value.trim()}”`}.` : turnedDown.why,
  }

  const edit = (text: string) => {
    const unfinished = check?.(text) ?? null
    const code = unfinished !== null || about === null ? null : findCode(text, about)
    const why = unfinished ?? (code && codeMessage(code.found))
    const kept = unfinished !== null ? before.current : code ? withoutCode(text, about ?? undefined) || earlier(code.found) : text
    setTurnedDown(why === null ? null : { text, why, kept })
    own.current = kept
    onChange(kept)
  }

  /** What was there before this edit, unless that already held the code. */
  const earlier = (found: string) => (before.current.toLowerCase().includes(found.toLowerCase()) && !check?.('') ? '' : before.current)

  // A form with a refused box doesn't send: the browser points at the box and says why.
  useEffect(() => box.current?.setCustomValidity(refused?.why ?? ''), [refused?.why])

  const shown = refused?.text ?? value
  const { maxLength = Infinity } = native
  const left = maxLength - shown.length
  useEffect(() => {
    // Phones that can't size a box to its text by themselves (iOS before 26).
    const element = box.current
    if (!element || CSS.supports('field-sizing', 'content')) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`
  }, [shown])

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (lines || event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (onEnter) onEnter(event.currentTarget)
    else event.currentTarget.form?.requestSubmit()
  }

  return (
    <div className="field">
      <label htmlFor={id} className={hideLabel ? 'unseen' : undefined}>
        {label}
      </label>
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      <textarea
        id={id}
        ref={box}
        rows={1}
        autoComplete="off"
        // React never hears about text typed before it has started, so wait for it.
        readOnly={!inBrowser}
        placeholder={example && `For example: ${example}`}
        {...native}
        value={shown}
        aria-invalid={refused !== null || undefined}
        aria-describedby={`${id}-hint ${id}-error`}
        onFocus={() => {
          before.current = own.current = value
          setTyping(true)
        }}
        onBlur={() => setTyping(false)}
        onKeyDown={onKeyDown}
        onChange={(event) => edit(lines ? event.target.value : event.target.value.replace(/\s*\n\s*/g, ' '))}
      />
      {left <= 0 && (
        <p className="hint" role="status">
          That is as long as it can be. Anything after it was left out.
        </p>
      )}
      {typing && left > 0 && left <= Math.min(20, maxLength * 0.15) && <p className="hint">{left === 1 ? '1 letter' : `${left} letters`} left.</p>}
      <div id={`${id}-error`} role="alert">
        {refused && <Refusal key={refused.text} box={id} why={refused.why} typing={typing} />}
      </div>
    </div>
  )
}

/** Waits for a pause in typing, so "1200" isn't called a code on the way to "1200 amps". */
function Refusal({ box, why, typing }: { box: string; why: string; typing: boolean }) {
  const [isShown, setShown] = useState(!typing)
  // Leaving the box ends the wait. Going back to it doesn't hide the message again.
  if (!typing && !isShown) setShown(true)
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 700)
    return () => clearTimeout(timer)
  }, [])

  const onRefused = use(OnRefused)
  useEffect(() => {
    if (!isShown) return
    onRefused(box, true)
    return () => onRefused(box, false)
  }, [onRefused, box, isShown])

  return (
    isShown && (
      <p className="error" ref={intoView}>
        {why}
      </p>
    )
  )
}

/** It appears under the box, which can be behind the bar at the bottom. */
const intoView = (message: HTMLElement | null) => message?.scrollIntoView({ block: 'nearest' })
