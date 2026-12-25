'use client'

import type { ChangeEvent } from 'react'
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
  const { store, preparing, photoNews } = useEditor()

  const add = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const files = [...(target.files ?? [])]
    target.value = '' // so the same photo can be chosen again
    if (files.length === 0) return
    const ids = await store.addFiles(files)
    onAdded?.(ids)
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
      {/* The tray covers the top of the page, which says it everywhere else. */}
      {onAdded && photoNews && (
        <p className="error" role="alert">
          {photoNews}
        </p>
      )}
    </div>
  )
}
