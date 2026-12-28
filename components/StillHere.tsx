'use client'

import { useEffect, useState } from 'react'
import { countDrafts } from '@/lib/client/drafts'
import { countWaiting, UploadQueue } from '@/lib/client/uploads'

interface Leftover {
  photos: number
  changes: number
  stalled: boolean
  /** Why the server didn't take a photo. */
  refused?: string
}

/**
 * What is still only on this device, home by home. The photos upload from here
 * as well, so leaving the editor doesn't stop them.
 */
export function StillHere({ homes }: { homes: { id: string; name: string }[] }) {
  const [left, setLeft] = useState<Record<string, Leftover>>({})

  useEffect(() => {
    const queues: UploadQueue[] = []
    const update = (id: string, change: (now: Leftover) => Partial<Leftover>) =>
      setLeft((all) => ({ ...all, [id]: { ...all[id]!, ...change(all[id]!) } }))
    let isOpen = true

    void countWaiting().then((waiting) => {
      if (!isOpen) return
      const drafts = countDrafts()
      const found = homes.filter(({ id }) => waiting.has(id) || drafts.has(id))
      setLeft(Object.fromEntries(found.map(({ id }) => [id, { photos: waiting.get(id) ?? 0, changes: drafts.get(id) ?? 0, stalled: false }])))
      for (const { id } of found) {
        if (!waiting.has(id)) continue
        const onDone = () => update(id, ({ photos }) => ({ photos: photos - 1 }))
        const onRefused = (_: string, refused: string) => update(id, ({ photos }) => ({ photos: photos - 1, refused }))
        const onStalled = (stalled: boolean) => update(id, () => ({ stalled }))
        const queue = new UploadQueue(id, { onDone, onRefused, onSignedOut: () => onStalled(true), onStalled })
        queues.push(queue)
        void queue.restore()
      }
    })

    const wake = () => queues.forEach((queue) => queue.sendNow())
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      isOpen = false
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', wake)
      for (const queue of queues) queue.stop()
    }
  }, [homes])

  return homes.map(({ id, name }) => {
    const { photos, changes, stalled, refused } = left[id] ?? { photos: 0, changes: 0 }
    if (photos + changes === 0 && !refused) return null
    const count = photos === 1 ? '1 photo' : `${photos} photos`
    return (
      <p className="still-here" role="status" key={id}>
        <b>{name}.</b>{' '}
        {photos > 0 && (stalled ? `${count} still on this device, waiting for signal. ` : `Uploading ${count}. Keep this page open. `)}
        {refused && `A photo was not added. ${refused} `}
        {changes > 0 && 'Some changes may be only on this device. Open this home to make sure they are saved.'}
      </p>
    )
  })
}
