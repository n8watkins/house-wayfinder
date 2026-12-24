'use client'

import { useState } from 'react'
import { api } from '@/lib/client/api'
import { countDrafts, forgetDrafts } from '@/lib/client/drafts'
import { countWaiting, forgetWaiting } from '@/lib/client/uploads'

/** Signs out and clears this device, after a warning if that would lose something. */
export function SignOut() {
  const [state, setState] = useState<{ unsent?: number; error?: string }>({})

  const signOut = async () => {
    try {
      await api('POST', '/api/sign-out')
    } catch (error) {
      return setState({ error: error instanceof Error ? error.message : 'You are still signed in. Try again.' })
    }
    forgetDrafts()
    await forgetWaiting()
    window.location.assign('/')
  }

  const ask = async () => {
    const unsent = (await countWaiting()) + countDrafts()
    if (unsent === 0) return signOut()
    setState({ unsent })
  }

  return (
    <div>
      {state.unsent ? (
        <div className="confirm" role="alert">
          <p>
            {state.unsent === 1 ? 'One change or photo has' : `${state.unsent} changes and photos have`} not been saved yet. Open the home while you have
            signal to save them. If you sign out now, they are lost.
          </p>
          <div className="buttons">
            <button type="button" className="button danger" onClick={() => void signOut()}>
              Sign out anyway
            </button>
            <button type="button" className="button" onClick={() => setState({})}>
              Stay signed in
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="text" onClick={() => void ask()}>
          Sign out
        </button>
      )}
      {state.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
    </div>
  )
}
