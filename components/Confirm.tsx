'use client'

import { useState, type ReactNode } from 'react'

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

/** Asks once more, right where the button was, before something that can't be undone. */
export function Confirm({ label, question, yes, no, onYes }: ConfirmProps) {
  const [state, setState] = useState<'closed' | 'asking' | 'busy'>('closed')
  const [error, setError] = useState('')
  if (state === 'closed') {
    return (
      <button type="button" className="text" onClick={() => setState('asking')}>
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

  return (
    <div className="confirm" role="group" aria-label={label}>
      <p>{question}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="buttons">
        <button type="button" className="button danger" autoFocus disabled={state === 'busy'} onClick={() => void agree()}>
          {yes}
        </button>
        <button type="button" className="button" disabled={state === 'busy'} onClick={() => setState('closed')}>
          {no}
        </button>
      </div>
    </div>
  )
}
