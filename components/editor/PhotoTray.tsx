'use client'

import { useState, type ReactNode } from 'react'
import { useInBrowser } from '@/components/LocalTime'
import { photoUses } from '@/lib/routes'
import { AddPhotos } from './AddPhotos'
import { useEditor } from './context'

interface PhotoTrayProps {
  title: string
  hint?: ReactNode
  /** Choose several, numbered in the order they are tapped. Otherwise one tap chooses and closes. */
  many?: { use: (count: number) => string; max: number }
  /** Photos that can't be chosen here. */
  isOff?: (photoId: string) => boolean
  onUse: (photoIds: string[]) => Promise<void> | void
  onClose: () => void
}

/**
 * Every photo of this home, in the order it was taken. One walk through the
 * house fills it, and each route is then made by tapping photos.
 */
export function PhotoTray({ title, hint, many, isOff, onUse, onClose }: PhotoTrayProps) {
  const { home, store, waiting, preparing } = useEditor()
  const inBrowser = useInBrowser()
  const [chosen, setChosen] = useState<string[]>([])
  const [error, setError] = useState('')
  const uses = photoUses(home)
  const firstUnused = home.photos.find((photo) => !uses.has(photo.id))?.id

  const choose = async (ids: string[]) => {
    try {
      await onUse(ids)
      onClose()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That did not work. Try again.')
    }
  }

  const tap = (id: string) => {
    if (!many) return void choose([id])
    setChosen(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id].slice(0, many.max))
  }

  // Photos added while the tray was empty are the whole walk. Later ones are probably for this route.
  const wasEmpty = home.photos.length === 0
  const added = (ids: string[]) => {
    if (many && !wasEmpty) setChosen([...chosen, ...ids].slice(0, many.max))
  }

  return (
    <dialog
      className="tray"
      aria-labelledby="tray-title"
      onClose={onClose}
      ref={(dialog) => {
        if (!dialog || dialog.open) return
        dialog.showModal()
        dialog.querySelector('[data-next]')?.scrollIntoView({ block: 'center' })
      }}
    >
      <header className="tray-head">
        <h2 id="tray-title">{title}</h2>
        <button type="button" className="text" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="tray-body">
        {hint && <p className="hint">{hint}</p>}
        <AddPhotos label={home.photos.length === 0 ? 'Choose the photos from your walk' : 'Add photos'} onAdded={added} />
        {preparing && <p role="status">Getting photo {preparing.done + 1} of {preparing.total} ready</p>}
        <ul className="photos">
          {home.photos.map((photo, i) => {
            const at = chosen.indexOf(photo.id)
            const used = uses.get(photo.id)
            const taken =
              inBrowser && photo.takenAt !== null
                ? `, taken at ${new Date(photo.takenAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
                : ''
            return (
              <li key={photo.id} data-next={photo.id === firstUnused || undefined}>
                <button
                  type="button"
                  aria-pressed={many ? at >= 0 : undefined}
                  disabled={isOff?.(photo.id)}
                  onClick={() => tap(photo.id)}
                >
                  <img src={store.photoUrl(photo.id, 'small')} alt="" width={photo.width} height={photo.height} loading="lazy" decoding="async" />
                  <span className="unseen">{`Photo ${i + 1} of ${home.photos.length}${taken}.`}</span>
                  {at >= 0 && (
                    <b>
                      <span className="unseen">Chosen as number </span>
                      {at + 1}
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
