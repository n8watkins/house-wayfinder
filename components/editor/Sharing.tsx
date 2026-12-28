'use client'

import { useEffect, useRef, useState } from 'react'
import { Confirm } from '@/components/Confirm'
import { Field } from '@/components/Field'
import { LocalTime, shortDate, useInBrowser } from '@/components/LocalTime'
import { QrCode } from '@/components/QrCode'
import { DEFAULT_LINK_DAYS, LINK_DAYS, MAX_ALARM_LINK_DAYS, offlineUntil, TEXT_LIMITS, type LinkDays } from '@/lib/limits'
import { isMapped, type Property, type ShareLink } from '@/lib/model'
import { checkHome, type Check } from '@/lib/readiness'
import { tellingLines } from '@/lib/share/view'
import { Go, useEditor } from './context'

const FOR: Record<LinkDays, string> = { 1: '1 day', 7: '7 days', 30: '30 days', 365: '1 year' }

export function Sharing() {
  const { home, links, waiting } = useEditor()
  const [made, setMade] = useState<string | null>(null)
  const [turnedOff, setTurnedOff] = useState(false)
  const ready = useRef<HTMLHeadingElement>(null)
  const working = useRef<HTMLHeadingElement>(null)
  const [now] = useState(() => Date.now())
  const { needed, better, shutoffsReady } = checkHome(home, waiting)
  const hasAlarm = mappedAlarms(home).length > 0
  const isOver = (link: ShareLink) => link.revokedAt !== null || link.expiresAt <= now
  const active = links.filter((link) => !isOver(link) && link.id !== made)
  const over = links.filter(isOver)
  const fresh = links.find((link) => link.id === made && !isOver(link))

  useEffect(() => {
    if (!made) return
    window.scrollTo({ top: 0 })
    ready.current?.focus({ preventScroll: true })
  }, [made])
  const onTurnedOff = () => {
    setTurnedOff(true)
    working.current?.focus()
  }

  return (
    <>
      <h1 id="view-title" tabIndex={-1}>
        Check and share
      </h1>

      {fresh && (
        <section className="ready" aria-labelledby="ready-title">
          <h2 id="ready-title" tabIndex={-1} ref={ready}>
            Link ready
          </h2>
          <p>
            It works until <LocalTime time={fresh.expiresAt} withClock />. Anyone who has it can open it.
          </p>
          <SendLink link={fresh} />
          <h3>Tell them yourself</h3>
          <ul>
            <li>The address. The link only has the name {home.name}.</li>
            {hasAlarm && !fresh.includeAlarm && <li>The alarm, by phone, if it will be on when they arrive. The link doesn’t mention it.</li>}
          </ul>
          <h3>Try it now</h3>
          <ol>
            <li>Open it on another phone. Scanning the QR code is quickest.</li>
            <li>Wait until it says it is saved on the phone.</li>
            <li>Turn on airplane mode and open it again.</li>
          </ol>
        </section>
      )}

      {needed.length > 0 && <Checks title="Before you can make a link" checks={needed} />}
      {better.length > 0 && <Checks title={shutoffsReady ? 'Worth doing, now or later' : 'Worth doing first'} checks={better} />}
      {needed.length + better.length === 0 && <p>Everything is on the map. Open the preview once, then make a link.</p>}

      {needed.length === 0 && <MakeLink key={made} onMade={setMade} />}

      <section>
        <h2 tabIndex={-1} ref={working}>
          Links that work now
        </h2>
        <p role="status">{turnedOff && 'That link is turned off.'}</p>
        {active.length === 0 && (
          <p>{fresh ? 'Only the one above.' : 'None yet. Make one for each person, so you can turn one off without affecting the others.'}</p>
        )}
        <ul className="links">
          {active.map((link) => (
            <li key={link.id}>
              <LinkFacts link={link} />
              <details>
                <summary>Send it again</summary>
                <SendLink link={link} />
              </details>
              <TurnOff link={link} onDone={onTurnedOff} />
            </li>
          ))}
          {fresh && (
            <li key={fresh.id}>
              <LinkFacts link={fresh} />
              <TurnOff link={fresh} onDone={onTurnedOff} />
            </li>
          )}
        </ul>
        {over.length > 0 && (
          <details>
            <summary>Links that have ended ({over.length})</summary>
            <ul className="links">
              {over.map((link) => (
                <li key={link.id}>
                  <LinkFacts link={link} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  )
}

function Checks({ title, checks }: { title: string; checks: Check[] }) {
  const [all, setAll] = useState(false)
  const shown = all ? checks : checks.slice(0, 6)
  return (
    <section className="checks">
      <h2>{title}</h2>
      <ul>
        {shown.map((check) => (
          <li key={check.text}>
            <Go to={check.go}>{check.text}</Go>
          </li>
        ))}
      </ul>
      {shown.length < checks.length && (
        <button type="button" className="text" onClick={() => setAll(true)}>
          Show {checks.length - shown.length} more
        </button>
      )}
    </section>
  )
}

function MakeLink({ onMade }: { onMade: (id: string) => void }) {
  const { home, store } = useEditor()
  const inBrowser = useInBrowser()
  const [label, setLabel] = useState('')
  const [days, setDays] = useState<LinkDays>(DEFAULT_LINK_DAYS)
  const [includeAlarm, setIncludeAlarm] = useState(false)
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false })
  const alarms = mappedAlarms(home)
  const telling = tellingLines(home, { includeAlarm })
  /** The link that was asked for last. Asking for the same one again, because the answer got lost, doesn't make another. */
  const asked = useRef({ for: '', id: '' })

  const make = async () => {
    setState({ busy: true })
    const input = { label, days, includeAlarm }
    if (asked.current.for !== JSON.stringify(input)) asked.current = { for: JSON.stringify(input), id: crypto.randomUUID() }
    try {
      const link = await store.makeLink({ id: asked.current.id, ...input })
      asked.current = { for: '', id: '' }
      onMade(link.id)
    } catch (error) {
      setState({ busy: false, error: error instanceof Error ? error.message : 'The link was not made. Try again.' })
    }
  }

  return (
    <section>
      <h2>Make a link</h2>
      <form
        inert={!inBrowser}
        onSubmit={(event) => {
          event.preventDefault()
          void make()
        }}
      >
        <Field
          label="Who is it for?"
          hint="Only you see this. No codes here either."
          value={label}
          onChange={setLabel}
          maxLength={TEXT_LIMITS.linkLabel}
          example="Sam, plumber"
        />
        <fieldset>
          <legend>How long should it work?</legend>
          <div className="choices">
            {LINK_DAYS.map((option) => (
              <label key={option}>
                <input
                  type="radio"
                  name="days"
                  checked={days === option}
                  disabled={includeAlarm && option > MAX_ALARM_LINK_DAYS}
                  onChange={() => setDays(option)}
                />
                <span>{FOR[option]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {alarms.length > 0 && (
          <>
            <label className="tick">
              <input
                type="checkbox"
                checked={includeAlarm}
                onChange={({ target }) => {
                  setIncludeAlarm(target.checked)
                  if (target.checked && days > MAX_ALARM_LINK_DAYS) setDays(MAX_ALARM_LINK_DAYS)
                }}
              />
              Show where the alarm is
            </label>
            <p>
              {includeAlarm ? 'On this link' : 'Not on this link'}: {alarms.map(({ label: name }) => name).join(', ')}.
            </p>
            <p className="warning">
              Only for someone who has to switch it off or work on it, and for 30 days at most. Never send the alarm code in the same message, or
              write it anywhere here.
            </p>
          </>
        )}
        {telling.length > 0 && (
          <div className="warning">
            <p>Anyone with the link can read these lines, so change them if you don’t want that known:</p>
            <ul>
              {telling.map(({ line, about }) => (
                <li key={line}>
                  “{line}” mentions {about}.
                </li>
              ))}
            </ul>
          </div>
        )}
        {state.error && (
          <p className="error" role="alert">
            {state.error}
          </p>
        )}
        <div className="buttons">
          <button type="submit" className="button primary" disabled={state.busy}>
            {state.busy ? 'Making the link' : 'Make link'}
          </button>
        </div>
      </form>
    </section>
  )
}

const mappedAlarms = (home: Property) => home.places.filter((place) => place.kind === 'alarm' && isMapped(place, home))

function LinkFacts({ link }: { link: ShareLink }) {
  const isOff = link.revokedAt !== null
  return (
    <div>
      <h3>{link.label || <>Link made <LocalTime time={link.createdAt} /></>}</h3>
      <p>
        {isOff ? 'Turned off' : 'Ends'} <LocalTime time={link.revokedAt ?? link.expiresAt} withClock />.{' '}
        {link.lastOpenedAt ? (
          <>
            Last opened <LocalTime time={link.lastOpenedAt} withClock />.
          </>
        ) : (
          'Not opened yet.'
        )}{' '}
        {link.includeAlarm && 'Shows where the alarm is.'}
      </p>
    </div>
  )
}

/** Ways to get a link to someone. The words tell them to open it while they still have signal. */
function SendLink({ link }: { link: ShareLink }) {
  const { home } = useEditor()
  const inBrowser = useInBrowser()
  const [showQr, setShowQr] = useState(false)
  const [said, setSaid] = useState('')
  const { url } = link
  if (!url) return <p className="hint">This link still works, but it can’t be shown again. Make a new one to send it to someone else.</p>

  // The browser knows the day it ends there. The server would have to guess the time zone.
  const until = inBrowser ? ` It works until ${shortDate(link.expiresAt)}.` : ''
  const words = `${home.name}: how to get from the front door to the shutoffs, photo by photo. Open this before you go, then it works without signal too.${until}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${words}\n${url}`)
      setSaid('Copied')
    } catch {
      setSaid('Copying did not work here. Press and hold the link above to copy it.')
    }
  }
  const canSend = inBrowser && typeof navigator.share === 'function'

  return (
    <div className="send">
      <div className="message">
        <p>{words}</p>
        {/* A full load, not a route change: share pages are not part of this app. */}
        <a className="url" href={url}>
          {url}
        </a>
      </div>
      <div className="buttons">
        {canSend && (
          // Closing the phone's share sheet also "fails", so there is nothing to report.
          <button type="button" className="button primary" onClick={() => void navigator.share({ text: words, url }).catch(() => {})}>
            Send it
          </button>
        )}
        <button type="button" className={canSend ? 'button' : 'button primary'} onClick={() => void copy()}>
          Copy message and link
        </button>
        <button type="button" className="button" aria-expanded={showQr} onClick={() => setShowQr(!showQr)}>
          {showQr ? 'Hide the QR code' : 'Show a QR code'}
        </button>
      </div>
      <p role="status">{said}</p>
      {showQr && <QrCode text={url} label={`QR code that opens the link for ${link.label || home.name}`} />}
    </div>
  )
}

function TurnOff({ link, onDone }: { link: ShareLink; onDone: () => void }) {
  const { store } = useEditor()
  // The latest a phone that has just opened it could still show its saved copy.
  const [until] = useState(() => offlineUntil(link, Date.now()))
  return (
    <Confirm
      label="Turn this link off"
      question={`It stops working within minutes on any phone that has signal. A phone that already saved it, and stays without signal, can still show its copy until ${shortDate(until)} at the latest.`}
      yes="Turn it off"
      no="Keep it"
      onYes={async () => {
        await store.turnOffLink(link.id)
        onDone()
      }}
    />
  )
}
