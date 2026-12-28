'use client'

import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { OnRefused } from '@/components/Field'
import { floorKey, HomeStore, placeKey, type HomeState } from '@/lib/client/home-store'
import type { Property, ShareLink } from '@/lib/model'
import { photosOnTheWay, type Target } from '@/lib/readiness'
import { aboutHome, addressOf, EditorContext, Go, isForNewTab, readAddress, useEditor } from './context'
import { Overview } from './Overview'
import { PlaceEditor } from './PlaceEditor'
import { PlaceList } from './PlaceList'
import { PlanEditor } from './PlanEditor'
import { Sharing } from './Sharing'

const SAVE_WORDS: Record<HomeState['save'], string> = {
  saved: 'Saved',
  saving: 'Saving',
  waiting: 'No signal. Kept on this device.',
  refused: 'Not saved',
  'signed-out': 'Not saved',
}

/** The editor for one home. Its parts are views of one page, so nothing has to load between them. */
export function Editor({ home, links }: { home: Property; links: ShareLink[] }) {
  const [store] = useState(() => new HomeStore(home, links))
  const view = readAddress(useSearchParams())
  const address = addressOf(home.id, view)
  const moved = useRef(false)

  /** The boxes with text in them that isn't saved, because it looks like a code. */
  const [refusedBoxes, setRefusedBoxes] = useState<readonly string[]>([])
  const onRefused = useCallback((box: string, refused: boolean) => {
    setRefusedBoxes((boxes) => (refused ? [...boxes, box] : boxes.filter((other) => other !== box)))
  }, [])

  const go = useCallback(
    (to: Target) => {
      if (isHeldBack()) return
      moved.current = true
      window.history.pushState(null, '', addressOf(home.id, to))
    },
    [home.id]
  )
  const editor = useMemo(() => ({ store, go }), [store, go])

  useEffect(() => store.start(), [store])
  useHoldingBack(address)
  useEffect(() => {
    // Going back should land where you were; going somewhere new starts at its heading.
    if (!moved.current) return
    moved.current = false
    window.scrollTo(0, 0)
    document.getElementById('view-title')?.focus({ preventScroll: true })
  }, [address])

  return (
    <EditorContext value={editor}>
      <TopBar view={view} isHoldingText={refusedBoxes.length > 0} />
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
          <OnRefused value={onRefused}>
            <CurrentView view={view} />
          </OnRefused>
        </main>
      </div>
    </EditorContext>
  )
}

/** Text that was refused is in its box and nowhere else. */
const refusedBox = () => document.querySelector<HTMLTextAreaElement>('main [aria-invalid="true"]')

/** Going on would lose it without a word, so go back to it instead. */
function isHeldBack(): boolean {
  const box = refusedBox()
  if (box) pointAt(box, 'center')
  return box !== null
}

function pointAt(element: HTMLElement, block: ScrollLogicalPosition): void {
  element.closest('details')?.setAttribute('open', '')
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block })
}

/** The same for the browser's own ways out: Back, Forward, reloading and closing. */
function useHoldingBack(address: string): void {
  const here = useRef(address)
  useEffect(() => {
    here.current = address
  }, [address])
  useEffect(() => {
    let told: string | undefined
    // It has already gone back when we hear of it. The same text stops somebody only once, so nobody gets stuck here.
    const onBack = (event: PopStateEvent) => {
      const text = refusedBox()?.value
      if (text === undefined || text === told) return
      told = text
      event.stopImmediatePropagation()
      window.history.pushState(null, '', here.current)
      isHeldBack()
    }
    const onLeave = (event: BeforeUnloadEvent) => {
      if (refusedBox()) event.preventDefault()
    }
    window.addEventListener('popstate', onBack, { capture: true })
    window.addEventListener('beforeunload', onLeave)
    return () => {
      window.removeEventListener('popstate', onBack, { capture: true })
      window.removeEventListener('beforeunload', onLeave)
    }
  }, [])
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

function TopBar({ view, isHoldingText }: { view: Target; isHoldingText: boolean }) {
  const { home, store, save, waiting, photoNews } = useEditor()
  /** How often "Preview" was pressed while something wasn't saved. */
  const [blocked, setBlocked] = useState(0)
  const onTheWay = photosOnTheWay(home, waiting)

  const preview = async () => {
    if (isHeldBack()) return
    await store.flush()
    const now = store.getState()
    const isSaved = now.save === 'saved' && photosOnTheWay(now.home, now.waiting) === 0
    if (isSaved) window.location.assign(`/homes/${home.id}/preview`)
    else setBlocked((times) => times + 1)
  }
  useEffect(() => {
    // It may be a question further up. One on another page is named below the bar.
    const inTheWay = document.querySelector<HTMLElement>('main .unsettled')
    if (blocked > 0 && inTheWay) pointAt(inTheWay, 'start')
  }, [blocked])

  /** Waits for a save that is on its way, or the list of homes would call it unsaved. */
  const leave = async (event: MouseEvent) => {
    if (isForNewTab(event)) return
    event.preventDefault()
    if (isHeldBack()) return
    await Promise.race([store.flush(), new Promise((resolve) => setTimeout(resolve, 3_000))])
    window.location.assign('/homes')
  }

  return (
    <header className="top">
      <div className="bar">
        {view.view === 'overview' ? (
          <a href="/homes" onClick={(event) => void leave(event)}>
            ← All homes
          </a>
        ) : (
          <Go to={{ view: 'overview' }}>← {home.name}</Go>
        )}
        <p role="status">{SAVE_WORDS[isHoldingText && save === 'saved' ? 'refused' : save]}</p>
        <button type="button" className="text" onClick={() => void preview()}>
          Preview
        </button>
      </div>
      {save === 'signed-out' && (
        <p className="notice" role="alert">
          You have been signed out. <a href={`/sign-in?next=${encodeURIComponent(addressOf(home.id, view))}`}>Sign in again</a> to finish saving. Your
          changes and photos are still on this device.
        </p>
      )}
      {blocked > 0 && save === 'waiting' && (
        <p className="notice" role="alert">
          The preview needs signal, because it shows what has been saved. Your changes are kept on this device.
        </p>
      )}
      {blocked > 0 && save === 'saved' && onTheWay > 0 && (
        <p className="notice" role="alert">
          Wait for {onTheWay === 1 ? '1 photo' : `${onTheWay} photos`} to finish uploading. The preview shows what has been saved.
        </p>
      )}
      <Refused view={view} />
      {photoNews && (
        <p className="notice" role="alert">
          {photoNews}{' '}
          <button type="button" className="text" onClick={() => store.dismissPhotoNews()}>
            OK
          </button>
        </p>
      )}
      <Uploads />
    </header>
  )
}

/** What could not be saved, said on every page but the one that already explains it. */
function Refused({ view }: { view: Target }) {
  const { home, problems } = useEditor()
  const refused: { name: string; go: Target }[] = [
    ...(aboutHome(problems).length > 0 && view.view !== 'overview' ? [{ name: 'About this home', go: { view: 'overview' } as const }] : []),
    ...home.places
      .filter(({ id }) => problems[placeKey(id)] && !(view.view === 'place' && view.id === id))
      .map(({ id, label }) => ({ name: label, go: { view: 'place', id } as const })),
    ...home.floors
      .filter(({ id }) => problems[floorKey(id)] && view.view !== 'plan')
      .map(({ name }) => ({ name: `Plan of ${name}`, go: { view: 'plan', place: null } as const })),
  ]
  if (refused.length === 0) return null
  return (
    <p className="notice" role="alert">
      Not saved, so links and the preview don’t show it yet:{' '}
      {refused.map(({ name, go }, i) => (
        <span key={i}>
          {i > 0 && ', '}
          <Go to={go}>{name}</Go>
        </span>
      ))}
    </p>
  )
}

/** What the photos are doing, for as long as some of them are only on this device. */
function Uploads() {
  const { waiting, uploads, stalled, durable, preparing, save } = useEditor()
  if (preparing) {
    return (
      <p className="notice" role="status">
        Getting photo {preparing.done + 1} of {preparing.total} ready. You can carry on, but keep this page open.
      </p>
    )
  }
  if (waiting.size === 0 || save === 'signed-out') return null
  const left = waiting.size === 1 ? '1 photo' : `${waiting.size} photos`
  return (
    <p className="notice" role="status">
      {!durable
        ? `This browser can’t keep photos if the page closes. Keep it open until ${left} ${waiting.size === 1 ? 'has' : 'have'} uploaded.`
        : stalled
          ? `No signal. ${left} ${waiting.size === 1 ? 'is' : 'are'} safe on this device and will upload when it is back.`
          : `Uploading photos: ${uploads - waiting.size} of ${uploads} done. You can carry on, but keep this page open.`}
    </p>
  )
}
