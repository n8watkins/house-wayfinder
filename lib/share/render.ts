import { ICONS } from '../icons'
import { isShutoff, KIND_INFO, KINDS, type Kind } from '../kinds'
import { flagShape, pinShape, ringShape } from '../marks'
import type { Photo, Point } from '../model'
import { GAS_BUTTON_LINE, linesThere, SAFETY } from '../safety'
import { sha256Hex } from '../security/token'
import { html, telHref, trusted, type Html } from './html'
import MARKS from './marks.client.css?raw'
import SCRIPT from './page.client.js?raw'
import PAGE from './page.client.css?raw'
import { allPlaces, saveOrder, type SharePlace, type ShareStep, type ShareView } from './view'

/**
 * Draws the page behind a share link: one HTML document with everything in it
 * except the photos, so the words are on screen as soon as anything is.
 *
 * It works without JavaScript: every place is a section that shows when the
 * address ends in its key (#water), so the phone's back button works too.
 */
export interface SharePageOptions {
  /** "demo" and "preview" are never saved as somebody's link, and "opened" isn't recorded. */
  mode: 'link' | 'demo' | 'preview'
  /** Where the photos are: `<photos><photo id>/<small|full>.jpg` */
  photos: string
  /** The name of this link's cache on the phone (see public/s/sw.js). */
  cache: string
  /** When the saved copy on a phone stops opening. */
  offlineUntil: number
  /** For a preview: where "Back to editing" goes, and what became of the alarm if the home has one. */
  preview?: { editor: string; alarm: 'shown' | 'left out' | null }
}

const STYLE = PAGE + MARKS

export interface SharePage {
  body: string
  headers: Record<string, string>
}

export async function renderSharePage(view: ShareView, options: SharePageOptions): Promise<SharePage> {
  const { tasks, needed } = saveOrder(view)
  const content = html`${options.preview && previewBar(options.preview)}
<main>${home(view)}
${allPlaces(view).map((place) => route(place, view, options.photos))}</main>`
  // Changes whenever the map does, so a phone can tell its saved copy is out of date. An update of the app is no
  // change of the map: nobody should distrust directions because of it, and every visit saves the page again anyway.
  const version = (await sha256Hex(JSON.stringify(view))).slice(0, 16)
  const body = await document(
    'House map',
    html`<body data-mode="${options.mode}" data-photos="${options.photos}" data-cache="${options.cache}" data-version="${version}" data-until="${options.offlineUntil}" data-needed="${needed}" data-save="${JSON.stringify(tasks)}">
${SYMBOLS}
${content}
<script>${trusted(SCRIPT)}</script>
</body>`
  )
  return {
    body,
    headers: {
      ...(await pageHeaders()),
      'X-Wayfinder': '1',
      'X-Wayfinder-Version': version,
      'X-Wayfinder-Offline-Until': String(options.offlineUntil),
    },
  }
}

/**
 * The page for a link that ended, was turned off or never existed: the same
 * words each time, and nothing about the property. A page that is still open
 * can tell from the time whether its link ran out or was turned off.
 */
export async function renderEndedPage(): Promise<SharePage> {
  const body = await document(
    'House map',
    html`<body><main class="message">
<h1>This link doesn’t work any more</h1>
<p>It may have ended or been turned off. Ask the person who sent it for a new one.</p>
<p>If anyone is in danger, call 911.</p>
</main></body>`
  )
  return { body, headers: { ...(await pageHeaders()), 'X-Wayfinder-Link': 'ended', 'X-Wayfinder-Time': String(Date.now()) } }
}

async function document(title: string, body: Html): Promise<string> {
  return html`${trusted('<!doctype html>')}
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="robots" content="noindex,nofollow">
<meta name="format-detection" content="telephone=no,address=no,email=no,date=no">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="data:,">
<style>${trusted(STYLE)}</style>
</head>
${body}
</html>
`.source
}

async function hash(source: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))
  return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`
}

/**
 * Only our own script and style may run here, matched by hash. Even if typed
 * text ever got through the escaping, it couldn't run or load anything.
 */
async function pageHeaders(): Promise<Record<string, string>> {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': [
      "default-src 'none'",
      `script-src ${await hash(SCRIPT)}`,
      `style-src ${await hash(STYLE)}`,
      "img-src 'self' blob: data:",
      "connect-src 'self'",
      "worker-src 'self'",
      "form-action 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ].join('; '),
    // no-transform: Cloudflare must not rewrite email addresses or add scripts to this page.
    'Cache-Control': 'private, no-store, no-transform',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  }
}

/* ---- pieces ---- */

const SYMBOLS = html`<svg class="symbols" aria-hidden="true">${KINDS.map(
  (kind) => html`<symbol id="i-${kind}" viewBox="0 0 24 24"><path fill-rule="evenodd" d="${ICONS[kind]}"/></symbol>`
)}</svg>`

const icon = (kind: Kind) => html`<svg class="icon" aria-hidden="true"><use href="#i-${kind}"/></svg>`

const caller = (view: ShareView) => view.contact && (view.contact.name || 'the manager')

function callButton(view: ShareView): Html | null {
  if (!view.contact) return null
  return html`<a class="button" href="${telHref(view.contact.phone)}"><span>Call ${caller(view)}: <span class="tel">${view.contact.phone}</span></span></a>`
}

function previewBar({ editor, alarm }: NonNullable<SharePageOptions['preview']>): Html {
  return html`<header class="preview">Preview. Only you can see this. <a href="${editor}">Back to editing</a>${
    alarm === 'left out' && html`<br>The alarm is left out, as on most links. <a href="${editor}/preview?alarm=1">Show it</a>`
  }${alarm === 'shown' && html`<br>This is a link that includes the alarm. <a href="${editor}/preview">Leave it out</a>`}</header>`
}

/**
 * The first screen is the emergency view: the shutoffs, before anything else,
 * and right below them the home from above with a pin for every place.
 * They come first in the page too, so they show even if the rest never arrives.
 * What the page has to say about itself sits between its two halves, because
 * "this map has changed" has to show on a place as well.
 */
function home(view: ShareView): Html {
  const hasMap = view.floors.length > 0
  return html`<div class="home" id="home">
<p class="name">${view.name}</p>
<h1>Emergency shutoffs</h1>
<ul${hasMap && html` class="signs"`}>${view.shutoffs.map(({ kind, state, places }) => {
    if (state === 'mapped') return places.map((place) => html`<li>${sign(place)}</li>`)
    return html`<li>${unmapped(kind, state, view)}</li>`
  })}</ul>
${hasMap && view.shutoffs.some(({ kind, state }) => kind === 'gas' && state === 'mapped') && html`<p class="smell">${GAS_BUTTON_LINE}</p>`}
${map(view)}
</div>
<p class="status" id="status" role="status"><noscript>Keep this page open. It can’t be saved on this phone.</noscript></p>
<div class="home">
${view.others.length > 0 && html`<h2>Other places</h2>
<ul>${view.others.map((place) => html`<li><a class="row" href="#${place.key}"><b>${place.label}</b>${place.where}</a></li>`)}</ul>`}
${callButton(view)}
<div class="foot">
<p>Can’t find something here? Ask the person who sent you this link.</p>
<button type="button" id="forget" hidden>Remove from this phone</button>
</div>
</div>`
}

/**
 * One picture from above at a time, chosen with radio buttons, so it needs no
 * script. The links above and below lead to the same places, so screen readers
 * and the keyboard skip the pins.
 */
function map(view: ShareView): Html | null {
  const { floors } = view
  if (floors.length === 0) return null
  const places = allPlaces(view).sort((one, other) => Number(isShutoff(one.kind)) - Number(isShutoff(other.kind)))
  return html`<div class="map" role="group" aria-label="The home from above">${floors.map(({ id, name, photo }, i) => {
    const pins = places.flatMap((place) => (place.plan?.floorId === id ? [pin(place, place.plan.at, photo)] : []))
    return html`
<input type="radio" name="floor" id="floor-${i}"${i === 0 && html` checked`}><label for="floor-${i}">${name}</label>
<div class="floor"><div class="photo plan" data-photo="${photo.id}"><svg viewBox="0 0 ${photo.width} ${photo.height}" aria-hidden="true">${pins}</svg><p class="wait">Map loading. Use the buttons.</p></div></div>`
  })}</div>`
}

function pin({ key, kind, label }: SharePlace, at: Point, photo: Photo): Html {
  const { cx, cy, r, edge, line, icon, name } = pinShape(photo, at, isShutoff(kind))
  return html`<a class="pin ${kind}" href="#${key}" tabindex="-1"><circle class="pin-edge" cx="${cx}" cy="${cy}" r="${r}" stroke-width="${edge}"/><circle class="pin-face" cx="${cx}" cy="${cy}" r="${r}" stroke-width="${line}"/><path class="flag-icon" fill-rule="evenodd" transform="${icon}" d="${ICONS[kind]}"/>${
    isShutoff(kind) && html`<text x="${name.x}" y="${name.y}" font-size="${name.size}" stroke-width="${name.line}" text-anchor="${name.anchor}">${label}</text>`
  }</a>`
}

function sign(place: SharePlace): Html {
  return html`<a class="sign ${place.kind}" href="#${place.key}">${icon(place.kind)}<span><b>${place.label}</b>${
    place.where && html`<span class="where">${place.where}</span>`
  }${place.kind === 'gas' && html`<span class="warn">${GAS_BUTTON_LINE}</span>`}</span></a>`
}

function unmapped(kind: Kind, state: 'missing' | 'absent', view: ShareView): Html {
  if (state === 'absent') {
    return html`<div class="unmapped">${icon(kind)}<span><b>No ${KIND_INFO[kind].name.toLowerCase()} in this home</b></span></div>`
  }
  const words = html`${icon(kind)}<span><b>${KIND_INFO[kind].label}</b>Not on this map. ${view.contact ? `Call ${caller(view)}.` : 'Ask the person who sent you this link.'}</span>`
  return view.contact
    ? html`<a class="unmapped" href="${telHref(view.contact.phone)}">${words}</a>`
    : html`<div class="unmapped">${words}</div>`
}

/** One place: what it is, what could hurt you, then the way there, one photo at a time. */
function route(place: SharePlace, view: ShareView, photos: string): Html {
  const { key, kind, label, steps, notes, plan } = place
  const target = steps.at(-1)
  const { before } = SAFETY[kind]
  const there = linesThere(kind, notes)
  const count = steps.length
  return html`<section class="route ${kind}" id="${key}" aria-labelledby="${key}-name">
<nav class="bar"><a href="#home">← All places</a>${view.contact && html`<a href="${telHref(view.contact.phone)}">Stuck? Call ${caller(view)}</a>`}</nav>
<div class="sign"><div><h1 id="${key}-name" tabindex="-1">${label}</h1>${place.where && html`<p class="where">${place.where}</p>`}</div>${
    target?.photo && html`<a class="thumb" href="#${key}-there" data-jump data-photo="${target.photo.id}" aria-label="Go to the photo of it"></a>`
  }</div>
${before.length > 0 && html`<div class="safety">${before.map((line) => html`<p>${line}</p>`)}</div>`}
${plan && html`<div class="part plan" id="${key}-plan"><h2>On the map: ${plan.floor}</h2>
${photoBox(plan.photo, photos, `${plan.floor} from above, with ${label} marked`, planted(plan.photo, plan.at, kind))}</div>`}
${count > 0
    ? html`<p class="count">Follow ${count === 1 ? 'this step' : `these ${count} steps`} from the front door</p>
<ol class="steps">${steps.map((step, i) => stepItem(step, i, place, photos))}</ol>`
    : html`<p class="count">There are no directions from the front door yet.${plan && ' Use the map above.'}</p>`}
${(notes.length > 0 || there.length > 0) && html`<div class="part"><h2>What to do</h2>
${notes.length > 0 && html`<ul class="notes">${notes.map((line) => html`<li>${line}</li>`)}</ul>`}
${there.length > 0 && html`<div class="there">${there.map((line) => html`<p>${line}</p>`)}</div>`}</div>`}
${callButton(view)}
<a class="button" href="#home">All places</a>
</section>`
}

function stepItem(step: ShareStep, index: number, place: SharePlace, photos: string): Html {
  const last = index === place.steps.length - 1
  const words = step.text || (last ? 'Here it is.' : step.mark ? 'Go to the circled spot.' : 'Go on until you see this.')
  return html`<li${last && html` id="${place.key}-there"`} class="${step.photo ? 'step' : 'alone'}">
${last && html`<p class="arrived">This is it: ${place.label}</p>`}
<p class="do"><span>${index + 1}</span>${words}</p>
${step.photo && photoBox(step.photo, photos, `Photo for step ${index + 1}${step.mark ? ', with the spot circled' : ''}`, step.mark && ring(step.photo, step.mark))}
</li>`
}

/** The drawing on top has the photo's exact shape, so it holds the space until the photo arrives. */
function photoBox(photo: Photo, photos: string, description: string, overlay: Html | null): Html {
  return html`<div class="photo" data-photo="${photo.id}"><svg viewBox="0 0 ${photo.width} ${photo.height}" role="img" aria-label="${description}">${overlay}</svg><p class="wait">Photo loading. Follow the words.</p><noscript><img src="${photos}${photo.id}/full.jpg" alt=""></noscript></div>`
}

function ring(photo: Photo, mark: Point): Html {
  const { cx, cy, r, edge, line } = ringShape(photo, mark)
  return html`<circle class="ring-edge" cx="${cx}" cy="${cy}" r="${r}" stroke-width="${edge}"/><circle class="ring" cx="${cx}" cy="${cy}" r="${r}" stroke-width="${line}"/>`
}

function planted(photo: Photo, at: Point, kind: Kind): Html {
  const { ring, pole, flag, icon, dot } = flagShape(photo, at)
  return html`<circle class="ring-edge" cx="${dot.cx}" cy="${dot.cy}" r="${ring.r}" stroke-width="${ring.edge}"/><circle class="ring" cx="${dot.cx}" cy="${dot.cy}" r="${ring.r}" stroke-width="${ring.line}"/><line class="pole" x1="${pole.x}" y1="${pole.y1}" x2="${pole.x}" y2="${pole.y2}" stroke-width="${pole.line}"/><rect class="flag" x="${flag.x}" y="${flag.y}" width="${flag.width}" height="${flag.height}" stroke-width="${flag.line}"/><path class="flag-icon" fill-rule="evenodd" transform="${icon}" d="${ICONS[kind]}"/><circle class="dot" cx="${dot.cx}" cy="${dot.cy}" r="${dot.r}" stroke-width="${dot.line}"/>`
}
