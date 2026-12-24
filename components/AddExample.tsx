'use client'

import { useState } from 'react'
import { api } from '@/lib/client/api'

/** Adds a finished, made-up home to look around in. */
export function AddExample() {
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false })

  const add = async () => {
    setState({ busy: true })
    try {
      const { id } = await api<{ id: string }>('POST', '/api/homes/example', { timeout: 60_000 })
      window.location.assign(`/homes/${id}`)
    } catch (error) {
      setState({ busy: false, error: error instanceof Error ? error.message : 'The example was not added. Try again.' })
    }
  }

  return (
    <>
      <button type="button" className="button" disabled={state.busy} onClick={() => void add()}>
        {state.busy ? 'Adding the example' : 'Add the example home'}
      </button>
      {state.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
    </>
  )
}
