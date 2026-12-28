'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useInBrowser } from '@/components/LocalTime'
import { photoUses } from '@/lib/routes'
import { AddPhotos } from './AddPhotos'
import { useEditor } from './context'
import { Picture } from './Picture'

interface PhotoTrayProps {
  title: string
  hint?: ReactNode
  /** What its button for new photos says. */
  addLabel?: string
  /** Choose several, numbered in the order they are tapped, starting at `first`. Otherwise one tap chooses and closes. */
  many?: { use: (count: number) => string; max: number; first?: number }
  /** Offers to add photos. The ones added to a route are then chosen for it. */
  canAdd?: boolean
  /** Photos that can't be chosen here. */
  isOff?: (photoId: string) => boolean
  onUse: (photoIds: string[]) => Promise<void> | void
  onClose: () => void
}

/**
 * Every photo of this home, in the order it was taken. One walk through the
 * house fills it, and each route is then made by tapping photos.
 */
export function PhotoTray({ title, hint, addLabel, many, canAdd = true, isOff, onUse, onClose }: PhotoTrayProps) {
  const { home, waiting, preparing } = useEditor()
  const inBrowser = useInBrowser()
  const dialog = useRef<HTMLDialogElement>(null)
  const [chosen, setChosen] = useState<string[]>([])
  const [error, setError] = useState('')
  const uses = photoUses(home)

  // Always at the top, where most routes begin: a list that opens somewhere else leads to the wrong photo being tapped.
  useEffect(() => dialog.current?.showModal(), [])
  // Closing it, rather than taking it away, puts the keyboard back where it was.
  const close = () => dialog.current?.close()

  const choose = async (ids: string[]) => {
    try {
      await onUse(ids)
      close()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That did not work. Try again.')
    }
  }

  const tap = (id: string) => {
    if (!many) return void choose([id])
    setChosen((now) => (now.includes(id) ? now.filter((other) => other !== id) : [...now, id].slice(0, many.max)))
  }

  // Photos added while the tray was empty are the whole walk. Later ones are probably for this route,
  // and one photo added where one is wanted is that one.
  const wasEmpty = home.photos.length === 0
  const added = (ids: string[]) => {
    if (!dialog.current) return // closed since: nobody is choosing here any more
    if (!many && ids.length === 1) return void choose(ids)
    if (wasEmpty || ids.length === 0) return
    if (many) setChosen((now) => [...new Set([...now, ...ids])].slice(0, many.max))
    requestAnimationFrame(() => dialog.current?.querySelector(`[data-photo="${ids[0]}"]`)?.scrollIntoView({ block: 'center' }))
  }

  return (
    <dialog className="tray" aria-labelledby="tray-title" onClose={onClose} ref={dialog}>
      <header className="tray-head">
        <h2 id="tray-title">{title}</h2>
        <button type="button" className="text" onClick={close}>
          Close
        </button>
      </header>
      <div className="tray-body">
        {hint && <p className="hint">{hint}</p>}
        {canAdd && <AddPhotos label={addLabel ?? (home.photos.length === 0 ? 'Choose the photos from your walk' : 'Add photos')} onAdded={added} />}
        {preparing && (
          <p role="status">
            Getting photo {preparing.done + 1} of {preparing.total} ready
          </p>
        )}
        <ul className="photos">
          {home.photos.map((photo, i) => {
            const at = chosen.indexOf(photo.id)
            const used = uses.get(photo.id)
            const taken =
              inBrowser && photo.takenAt !== null
                ? `, taken at ${new Date(photo.takenAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
                : ''
            return (
              <li key={photo.id} data-photo={photo.id}>
                <button
                  type="button"
                  aria-pressed={many ? at >= 0 : undefined}
                  disabled={isOff?.(photo.id)}
                  onClick={() => tap(photo.id)}
                >
                  <Picture photo={photo} size="small" loading="lazy" decoding="async" />
                  <span className="unseen">{`Photo ${i + 1} of ${home.photos.length}${taken}.`}</span>
                  {at >= 0 && (
                    <b>
                      <span className="unseen">Chosen as number </span>
                      {at + (many?.first ?? 1)}
                    </b>
                  )}
                  {used && (
                    <span className="used">
                      <span className="unseen">Used in </span>
                      {used.join(', ')}
                    </span>
                  )}
                  {waiting.has(photo.id) && <i title="Waiting to upload" />}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
      {many && (
        <footer className="tray-foot">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="button primary" disabled={chosen.length === 0} onClick={() => void choose(chosen)}>
            {many.use(chosen.length)}
          </button>
        </footer>
      )}
    </dialog>
  )
}
