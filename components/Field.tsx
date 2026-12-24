'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { useInBrowser } from '@/components/LocalTime'
import { codeMessage, findCode } from '@/lib/guard'
import { isPhone } from '@/lib/text'

/** Says why a text can't be saved, or null if it can. */
export type TextCheck = (text: string) => string | null

/** Refuses anything that looks like an alarm, door or Wi-Fi code. `about` is what the text describes. */
export function noCodes(about = ''): TextCheck {
  return (text) => {
    const hit = findCode(text, about)
    return hit && codeMessage(hit.found)
  }
}

export const notEmpty =
  (message: string): TextCheck =>
  (text) =>
    text.trim() === '' ? message : noCodes()(text)

export const phoneNumber: TextCheck = (text) =>
  text.trim() === '' || isPhone(text.trim()) ? null : 'That does not look like a phone number yet. It is saved once it does.'

type Native = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value' | 'onKeyDown'>

interface FieldProps extends Native {
  label: ReactNode
  /** Reads the label out loud but doesn't show it, where the page already says it. */
  hideLabel?: boolean
  value: string
  onChange: (value: string) => void
  check?: TextCheck
  hint?: ReactNode
  /** Several lines. Otherwise long text still wraps, but Enter means "done". */
  lines?: boolean
  onEnter?: (box: HTMLTextAreaElement) => void
}

/**
 * Every box a manager types in. Text that fails the check stays in the box, and
 * nowhere else: it isn't saved, not even on this device. The sentences around it
 * are, or else what was there before this edit, so half a code doesn't stay behind.
 */
export function Field({ label, hideLabel, value, onChange, check = noCodes(), hint, lines, onEnter, ...native }: FieldProps) {
  const id = useId()
  const box = useRef<HTMLTextAreaElement>(null)
  const inBrowser = useInBrowser()
  const before = useRef(value)
  const [refused, setRefused] = useState<{ text: string; why: string } | null>(null)

  const edit = (text: string) => {
    const why = check(text)
    setRefused(why === null ? null : { text, why })
    onChange(why === null ? text : sentencesThatPass(text, check) || before.current)
  }

  const shown = refused?.text ?? value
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
        {...native}
        value={shown}
        aria-invalid={refused !== null || undefined}
        aria-describedby={`${id}-hint ${id}-error`}
        onFocus={() => {
          before.current = value
        }}
        onKeyDown={onKeyDown}
        onChange={(event) => edit(lines ? event.target.value : event.target.value.replace(/\s*\n\s*/g, ' '))}
      />
      <div id={`${id}-error`} role="alert">
        {refused && <Refusal key={refused.text} why={refused.why} />}
      </div>
    </div>
  )
}

function sentencesThatPass(text: string, check: TextCheck): string {
  let kept = ''
  for (const sentence of text.match(/[^.!?\n]+[.!?\n]*\s*/g) ?? []) if (check(kept + sentence) === null) kept += sentence
  return kept.trim()
}

/** Waits for a pause in typing, so "1200" isn't called a code on the way to "1200 amps". */
function Refusal({ why }: { why: string }) {
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setPaused(true), 700)
    return () => clearTimeout(timer)
  }, [])
  return paused && <p className="error">{why}</p>
}
