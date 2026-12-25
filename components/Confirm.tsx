'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

interface ConfirmProps {
  /** The first button: "Delete this home". */
  label: string
  /** What will happen, in full, before anyone agrees to it. */
  question: ReactNode
  /** The button that does it, and the one that doesn't. */
  yes: string
  no: string
  /** Throws an Error with a message for the person if it didn't work. */
  onYes: () => Promise<void> | void
}

/**
 * Asks once more, right where the button was, before something that can't be
 * undone. The answer waits a moment, so a double tap can't both ask and agree.
 */
export function Confirm({ label, question, yes, no, onYes }: ConfirmProps) {
  const [state, setState] = useState<'closed' | 'opening' | 'asking' | 'busy' | 'kept'>('closed')
  const [error, setError] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const id = useId()
  useEffect(() => {
    if (state !== 'opening') return
    box.current?.focus() // on the question, not on the button that does it
    const timer = setTimeout(() => setState('asking'), 700)
    return () => clearTimeout(timer)
  }, [state])
  if (state === 'closed' || state === 'kept') {
    return (
      <button type="button" className="text" autoFocus={state === 'kept'} onClick={() => setState('opening')}>
        {label}
      </button>
    )
  }

  const agree = async () => {
    setState('busy')
    setError('')
    try {
      await onYes()
      setState('closed')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That did not work. Try again.')
      setState('asking')
    }
  }

  const keep = () => setState('kept')
  return (
    <div
      className="confirm"
      role="group"
      aria-label={label}
      aria-describedby={id}
      tabIndex={-1}
      ref={box}
      onKeyDown={({ key }) => key === 'Escape' && state !== 'busy' && keep()}
    >
      <p id={id}>{question}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="buttons">
        <button type="button" className="button" disabled={state !== 'asking'} onClick={keep}>
          {no}
        </button>
        <button type="button" className="button danger" disabled={state !== 'asking'} onClick={() => void agree()}>
          {yes}
        </button>
      </div>
    </div>
  )
}
