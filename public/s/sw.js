/* Opens a saved map when there is no signal. The page itself does the saving
   (lib/share/page.client.js); this only answers when somebody opens the link:
   from the network if it is quick, otherwise from the copy on the phone.

   Never rename or move this file. A phone that saved a map keeps asking for it
   here, and a missing service worker means a map that no longer opens offline. */
'use strict'

const PREFIX = 'hw-share-'
const PAGE = '/s/_saved/page'
const LINK = /^\/s\/([0-9a-f]{32}|demo)$/
/* With a saved copy at hand, nobody waits longer than this for the network. */
const QUICK = 2000
const SLOWEST = 25000

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(openMaps().then(sweep).then(() => self.clients.claim())))

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  const link = event.request.mode === 'navigate' && url.origin === self.location.origin && LINK.exec(url.pathname)
  if (!link) return
  const name = cacheName(link[1])
  const saved = name.then(savedPage)
  const network = Promise.all([name, saved]).then(([n, copy]) => fromNetwork(url.pathname, n, copy !== null))
  /* Keeps going after the saved copy is on screen, so that copy is refreshed or removed. */
  event.waitUntil(
    Promise.all([name, network.then((got) => got.ours, () => false)]).then(([n, isUsing]) => sweep(isUsing ? [n] : []))
  )
  event.respondWith(saved.then((copy) => (copy ? quickest(copy, network) : network.then((got) => got.response, noSignal))))
})

/* Named after a hash of the link, so the link itself can't be read out of storage. */
async function cacheName(token) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return PREFIX + Array.from(new Uint8Array(hash).subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join('')
}

/* Our server marks its pages. A Wi-Fi sign-in page or an error page on the way
   to us has no mark, so it can neither replace a saved map nor remove one. */
async function fromNetwork(path, name, hasCopy) {
  const stop = new AbortController() // AbortSignal.timeout is missing before iOS 16
  const timer = setTimeout(() => stop.abort(), SLOWEST)
  const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin', redirect: 'manual', signal: stop.signal })
  if (response.headers.get('X-Wayfinder-Link') === 'ended') {
    await caches.delete(name).catch(() => {})
    return { response, ours: true }
  }
  if (response.status !== 200 || response.headers.get('X-Wayfinder') !== '1') return { response, ours: false }
  /* Nothing to fall back on: show the page while it arrives, however slowly. */
  if (!hasCopy) {
    clearTimeout(timer)
    return { response, ours: true }
  }
  /* The whole page first, so a download that stalls counts as slow. */
  const body = await response.blob()
  const headers = new Headers(response.headers)
  headers.delete('Content-Encoding')
  headers.delete('Content-Length')
  headers.set('X-Saved-At', String(Date.now()))
  const page = new Response(body, { headers })
  try {
    if (await caches.has(name)) await (await caches.open(name)).put(PAGE, page.clone())
  } catch { /* no room: the copy already there stays */ }
  return { response: page, ours: true }
}

async function savedPage(name) {
  try {
    if (!(await caches.has(name))) return null
    const page = await (await caches.open(name)).match(PAGE, { ignoreVary: true })
    if (page && isCurrent(page)) return page
  } catch { /* broken storage: as if nothing was saved */ }
  return null
}

const isCurrent = (page) => Date.now() < Number(page.headers.get('X-Wayfinder-Offline-Until'))

function quickest(saved, network) {
  const slow = new Promise((resolve) => setTimeout(resolve, QUICK, saved))
  return Promise.race([network.then((got) => (got.ours ? got.response : saved), () => saved), slow])
}

/* A saved map ends when its link does, even on a phone that never comes back
   online. If its page was never saved, the photos know that day too. A map that
   is being saved right now stays: its page would go on putting things into a
   copy that is gone, and call it saved. */
async function sweep(using) {
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || using.includes(name)) continue
    const cache = await caches.open(name)
    const saved = (await cache.match(PAGE, { ignoreVary: true })) || (await cache.matchAll())[0]
    if (saved && !isCurrent(saved)) await caches.delete(name)
  }
}

/* The copies of the maps that are open on this phone. */
async function openMaps() {
  const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const links = open.map((client) => LINK.exec(new URL(client.url).pathname)).filter(Boolean)
  return Promise.all(links.map((link) => cacheName(link[1])))
}

function noSignal() {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No signal</title>
<style>body{margin:0 auto;max-width:36rem;padding:3rem 1rem;font:1.25rem/1.4 system-ui,sans-serif;color:#000;background:#fff}h1{font-size:1.75rem;line-height:1.15;margin:0}a{display:block;margin-top:1.5rem;padding:1.25rem;border:3px solid;border-radius:.75rem;color:inherit;font-weight:800;text-align:center;text-decoration:none}</style>
<h1>No signal, and this map is not saved on this phone</h1><p>Move to where you have signal, then try again. In an emergency, call 911.</p><a href="">Try again</a></html>`,
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" } }
  )
}
