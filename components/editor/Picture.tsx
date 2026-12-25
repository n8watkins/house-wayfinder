'use client'

import { useCallback, useEffect, useState, type ComponentProps } from 'react'
import type { Photo } from '@/lib/model'
import { useEditor } from './context'

const RETRY_AFTER = 20_000

interface PictureProps extends Omit<ComponentProps<'img'>, 'src' | 'width' | 'height' | 'onError'> {
  photo: Photo
  size: 'small' | 'full'
}

/** A photo of this home. One that can't load says so, and tries again by itself: a blank box looks like a lost photo. */
export function Picture({ photo, size, alt = '', ...rest }: PictureProps) {
  const { store } = useEditor()
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  // It can have failed already when React takes over the page, and then `onError` never hears of it.
  const check = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth === 0) setFailed(true)
  }, [])

  useEffect(() => {
    if (!failed) return
    const again = () => {
      if (document.visibilityState !== 'visible') return
      setFailed(false)
      setTries((before) => before + 1)
    }
    const timer = setInterval(again, RETRY_AFTER)
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [failed])

  return (
    <img
      {...rest}
      key={tries}
      ref={check}
      src={store.photoUrl(photo.id, size)}
      alt={failed ? 'No signal' : alt}
      width={photo.width}
      height={photo.height}
      onError={() => setFailed(true)}
    />
  )
}
