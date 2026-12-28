'use client'

import { useState } from 'react'
import { api } from '@/lib/client/api'
import { countDrafts, forgetDrafts } from '@/lib/client/drafts'
import { countWaiting, forgetWaiting } from '@/lib/client/uploads'

/** Signs out and clears this device, after a warning if that would lose something. */
export function SignOut({ homes }: { homes: { id: string; name: string }[] }) {
  const [state, setState] = useState<{ warning?: string; error?: string }>({})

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
    const unsent = new Set([...(await countWaiting()).keys(), ...countDrafts().keys()])
    if (unsent.size === 0) return signOut()
    const names = homes.filter(({ id }) => unsent.has(id)).map(({ name }) => name)
    setState({
      warning:
        names.length > 0
          ? `Some changes or photos may be only on this device. To make sure they are saved, open ${names.join(' and ')} while you have signal.`
          : 'Some changes on this device are for a home that was deleted, or that another manager added.',
    })
  }

  return (
    <div>
      {state.warning ? (
        <div className="confirm" role="alert">
          <p>{state.warning} If you sign out now, they are lost.</p>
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
