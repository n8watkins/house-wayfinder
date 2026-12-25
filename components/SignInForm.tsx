'use client'

import { useEffect, useRef, useState } from 'react'
import { useInBrowser } from '@/components/LocalTime'
import { api } from '@/lib/client/api'

const EMAIL_KEY = 'hw:sign-in-email'

/**
 * Email, then the 6-digit code from it. The address is remembered for this tab,
 * because phones often reload the page while the mail app is open.
 */
export function SignInForm({ next }: { next: string }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [state, setState] = useState<{ busy: boolean; error?: string; note?: string }>({ busy: false })
  const emailBox = useRef<HTMLInputElement>(null)
  const codeBox = useRef<HTMLInputElement>(null)
  const inBrowser = useInBrowser()

  useEffect(() => {
    // Only the browser knows these, so they can't be part of the first render: the address
    // this tab is waiting for a code for, and one filled in before this script had started.
    const waiting = sessionStorage.getItem(EMAIL_KEY)
    const typed = emailBox.current?.value
    queueMicrotask(() => {
      if (waiting) setSent(true)
      setEmail((email) => waiting || typed || email)
    })
  }, [])

  const run = async (work: () => Promise<void>) => {
    setState({ busy: true })
    try {
      await work()
    } catch (error) {
      setState({ busy: false, error: error instanceof Error ? error.message : 'That did not work. Try again.' })
    }
  }

  const askForCode = () =>
    run(async () => {
      await api('POST', '/api/sign-in/code', { body: { email } })
      sessionStorage.setItem(EMAIL_KEY, email)
      setState({ busy: false, note: sent ? 'A new code is on its way.' : undefined })
      setSent(true)
      setCode('')
      codeBox.current?.focus()
    })

  const signIn = () =>
    run(async () => {
      await api('POST', '/api/sign-in', { body: { email, code } })
      sessionStorage.removeItem(EMAIL_KEY)
      window.location.assign(next)
    })

  const startOver = () => {
    sessionStorage.removeItem(EMAIL_KEY)
    setSent(false)
    setCode('')
    setState({ busy: false })
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void (sent ? signIn() : askForCode())
      }}
    >
      {sent ? (
        <>
          <p>If {email} can sign in, a code is on its way there. It works for ten minutes.</p>
          <div className="field">
            <label htmlFor="code">6-digit code</label>
            <input
              id="code"
              ref={codeBox}
              className="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
              maxLength={12}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
        </>
      ) : (
        <div className="field">
          <label htmlFor="email">Email</label>
          <p className="hint">For invited managers. We email you a 6-digit code, and there is no password.</p>
          <input
            id="email"
            ref={emailBox}
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
      )}
      <div role="alert">{state.error && <p className="error">{state.error}</p>}</div>
      <div role="status">{state.note && <p>{state.note}</p>}</div>
      <div className="buttons">
        <button type="submit" className="button primary" disabled={state.busy || !inBrowser}>
          {sent ? 'Sign in' : 'Email me a code'}
        </button>
      </div>
      {sent && (
        <div className="buttons">
          <button type="button" className="text" disabled={state.busy} onClick={() => void askForCode()}>
            Send a new code
          </button>
          <button type="button" className="text" onClick={startOver}>
            Use a different email
          </button>
        </div>
      )}
    </form>
  )
}
