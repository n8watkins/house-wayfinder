'use client'

import { createContext, use, useSyncExternalStore, type ComponentProps, type MouseEvent } from 'react'
import type { HomeState, HomeStore } from '@/lib/client/home-store'
import type { Target } from '@/lib/readiness'

interface EditorValue {
  store: HomeStore
  /** Shows another part of the editor. */
  go: (to: Target) => void
}

export const EditorContext = createContext<EditorValue | null>(null)

/** The home being edited, and everything that can be done to it. */
export function useEditor() {
  const editor = use(EditorContext)
  if (!editor) throw new Error('This belongs inside <Editor>')
  const state = useSyncExternalStore(editor.store.subscribe, editor.store.getState, editor.store.getState)
  return { ...editor, ...state }
}

/** The problems with what the overview shows about the home itself, by key. */
export const aboutHome = (problems: HomeState['problems']): string[] => Object.keys(problems).filter((key) => key.split(':')[0] === 'home')

/** Each part of the editor has an address, so Back, reload and bookmarks work. */
export function addressOf(homeId: string, to: Target): string {
  const path = `/homes/${homeId}`
  if (to.view === 'place') return `${path}?place=${to.id}`
  if (to.view === 'plan') return `${path}?plan=${to.place ?? ''}`
  return to.view === 'share' ? `${path}?share=` : path
}

export function readAddress(query: URLSearchParams): Target {
  const place = query.get('place')
  if (place) return { view: 'place', id: place }
  if (query.has('plan')) return { view: 'plan', place: query.get('plan') || null }
  return { view: query.has('share') ? 'share' : 'overview' }
}

/** Whether a click asks for a new tab or window, which is the browser's business. */
export const isForNewTab = (event: MouseEvent): boolean => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey

/** A link within the editor. It never asks the server for anything, so a weak signal can't hold it up. */
export function Go({ to, onClick, ...link }: { to: Target } & Omit<ComponentProps<'a'>, 'href'>) {
  const { home, go } = useEditor()
  return (
    <a
      href={addressOf(home.id, to)}
      onClick={(event) => {
        onClick?.(event)
        if (isForNewTab(event)) return
        event.preventDefault()
        go(to)
      }}
      {...link}
    />
  )
}
