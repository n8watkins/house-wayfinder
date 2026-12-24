'use client'

import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HomeStore, type HomeState } from '@/lib/client/home-store'
import type { Property, ShareLink } from '@/lib/model'
import type { Target } from '@/lib/readiness'
import { addressOf, EditorContext, Go, readAddress, useEditor } from './context'
import { Overview } from './Overview'
import { PlaceEditor } from './PlaceEditor'
import { PlaceList } from './PlaceList'
import { PlanEditor } from './PlanEditor'
import { Sharing } from './Sharing'

const SAVE_WORDS: Record<HomeState['save'], string> = {
  saved: 'Saved',
  saving: 'Saving',
  waiting: 'No signal. Kept on this device.',
  'signed-out': 'Not saved',
}

/** The editor for one home. Its parts are views of one page, so nothing has to load between them. */
export function Editor({ home, links }: { home: Property; links: ShareLink[] }) {
  const [store] = useState(() => new HomeStore(home, links))
  const view = readAddress(useSearchParams())
  const address = addressOf(home.id, view)
  const moved = useRef(false)

  const go = useCallback(
    (to: Target) => {
      moved.current = true
      window.history.pushState(null, '', addressOf(home.id, to))
    },
    [home.id]
  )
  const editor = useMemo(() => ({ store, go }), [store, go])

  useEffect(() => store.start(), [store])
  useEffect(() => {
    // Going back should land where you were; going somewhere new starts at its heading.
    if (!moved.current) return
    moved.current = false
    window.scrollTo(0, 0)
    document.getElementById('view-title')?.focus({ preventScroll: true })
  }, [address])

  return (
    <EditorContext value={editor}>
      <TopBar view={view} />
      <div className={view.view === 'overview' ? 'desk' : 'desk with-list'}>
        {view.view !== 'overview' && (
          <nav className="aside" aria-label="This home">
            <PlaceList current={view.view === 'place' ? view.id : undefined} />
            <Go to={{ view: 'plan', place: null }} aria-current={view.view === 'plan' ? 'page' : undefined}>
              Floor plans
            </Go>
            <Go to={{ view: 'share' }} aria-current={view.view === 'share' ? 'page' : undefined}>
              Check and share
            </Go>
          </nav>
        )}
        <main>
          <CurrentView view={view} />
        </main>
      </div>
    </EditorContext>
  )
}

function CurrentView({ view }: { view: Target }) {
  const { home } = useEditor()
  if (view.view === 'overview') return <Overview />
  if (view.view === 'share') return <Sharing />
  if (view.view === 'plan') return <PlanEditor key={view.place} start={view.place} />
  const place = home.places.find(({ id }) => id === view.id)
  if (place) return <PlaceEditor key={place.id} place={place} />
  return (
    <>
      <h1 id="view-title" tabIndex={-1}>
        This place isn’t here any more
      </h1>
      <p>It may have been deleted.</p>
      <Go to={{ view: 'overview' }} className="button">
        Back to {home.name}
      </Go>
    </>
  )
}

function TopBar({ view }: { view: Target }) {
  const { home, store, save } = useEditor()
  const [blocked, setBlocked] = useState(false)

  const preview = async () => {
    await store.flush()
    const isSaved = store.getState().save === 'saved'
    setBlocked(!isSaved)
    if (isSaved) window.location.assign(`/homes/${home.id}/preview`)
  }

  return (
    <header className="top">
      <div className="bar">
        {view.view === 'overview' ? <a href="/homes">← All homes</a> : <Go to={{ view: 'overview' }}>← {home.name}</Go>}
        <p role="status">{SAVE_WORDS[save]}</p>
        <button type="button" className="text" onClick={() => void preview()}>
          Preview
        </button>
      </div>
      {save === 'signed-out' && (
        <p className="notice" role="alert">
          You have been signed out. <a href={`/sign-in?next=${encodeURIComponent(addressOf(home.id, view))}`}>Sign in again</a> to finish saving. Your
          changes are still on this device.
        </p>
      )}
      {blocked && save !== 'signed-out' && (
        <p className="notice" role="alert">
          The preview needs signal, because it shows what has been saved. Your changes are kept on this device.
        </p>
      )}
      <Uploads />
    </header>
  )
}

/** What the photos are doing, for as long as some of them are only on this device. */
function Uploads() {
  const { waiting, uploads, stalled, durable } = useEditor()
  if (waiting.size === 0) return null
  const left = waiting.size === 1 ? '1 photo' : `${waiting.size} photos`
  return (
    <p className="notice" role="status">
      {!durable
        ? `This browser can’t keep photos if the page closes. Keep it open until ${left} ${waiting.size === 1 ? 'has' : 'have'} uploaded.`
        : stalled
          ? `No signal. ${left} ${waiting.size === 1 ? 'is' : 'are'} safe on this device and will upload when it is back.`
          : `Uploading photos: ${uploads - waiting.size} of ${uploads} done. You can carry on.`}
    </p>
  )
}
