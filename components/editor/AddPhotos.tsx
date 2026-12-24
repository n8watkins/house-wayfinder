'use client'

import { useState, type ChangeEvent } from 'react'
import { useEditor } from './context'

interface AddPhotosProps {
  /** The first button's words: "Choose the photos from your walk". */
  label?: string
  onAdded?: (ids: string[]) => void
}

/**
 * Two ways in, because phones treat them differently: many photos at once from
 * the library, or one from the camera. Listing only these types makes an iPhone
 * hand over its HEIC photos as JPEGs.
 */
export function AddPhotos({ label = 'Add photos', onAdded }: AddPhotosProps) {
  const { store, preparing } = useEditor()
  const [failed, setFailed] = useState(0)

  const add = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const files = [...(target.files ?? [])]
    target.value = '' // so the same photo can be chosen again
    if (files.length === 0) return
    const added = await store.addFiles(files)
    setFailed(added.failed)
    onAdded?.(added.ids)
  }

  return (
    <div>
      <div className="buttons">
        <label className="button primary">
          {label}
          <input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={preparing !== null} onChange={add} />
        </label>
        <label className="button touch-only">
          Take one now
          <input type="file" accept="image/jpeg" capture="environment" disabled={preparing !== null} onChange={add} />
        </label>
      </div>
      {failed > 0 && (
        <p className="error" role="alert">
          We could not open {failed === 1 ? '1 photo' : `${failed} photos`}. Try again, or take a new one. Any others were added.
        </p>
      )}
    </div>
  )
}
