/* The share page's script. Everything on the page already works without it: it
   loads the photos in the most useful order, keeps a copy on the phone, and
   says honestly whether that worked. Plain browser JavaScript, no build step:
   lib/share/render.ts puts this file into the page as it is. */
(function () {
  'use strict'
  var data = document.body.dataset
  if (!data.photos) return
  var preview = data.mode === 'preview'
  var home = location.pathname
  var status = document.getElementById('status')
  var tasks = JSON.parse(data.save)
  var needed = Number(data.needed)
  var openedAt = Date.now()
  /* Every copy ends on a certain day, so a phone whose date is past it would
     throw the copy away at once. Only the server can tell when this link ends. */
  var wrongDate = !preview && openedAt > Number(data.until)
  var urls = {}
  var failed = {}
  var all = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)) }
  var wait = function (ms) { return new Promise(function (done) { setTimeout(done, ms) }) }
  var nothing = function () {}

  /* The copy on this phone, and what is known about it. */
  var PAGE = '/s/_saved/page'
  var cache = null /* null when there is nowhere to keep one */
  var full = false /* the phone has no room left */
  var removed = false /* the person took the copy off the phone */
  var kept = {} /* photos in the copy */
  var looked = false /* so `kept` is complete */
  var stored = false /* this very page is in it too */
  var works = false /* the service worker that opens the copy is running */
  var savedAt = 0
  var heard = false /* our server has answered during this visit */
  var silent = false /* it didn't, the last time we asked */
  var updated = false /* it answered with a newer version of this page */
  var over = false /* the link ran out during this visit */
  var savedKey = function (task) { return '/s/_saved/' + task + '.jpg' }

  /* `look` decides whether it also shows on a place: "changed", "old" and "here" do. */
  function say(text, look) {
    if (!status || status.dataset.text === text) return
    status.dataset.text = text
    status.textContent = text
    status.className = 'status ' + (look || '')
  }

  function isToday(date) { return date.toDateString() === new Date().toDateString() }
  function clock(date) { return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }
  function day(date) { return date.toLocaleDateString([], { month: 'long', day: 'numeric' }) }
  function ending(date) {
    if (isToday(date)) return clock(date)
    return day(date) + (date - Date.now() < 2 * 864e5 ? ' at ' + clock(date) : '')
  }

  /* fetch that gives up once nothing has arrived for a while. A slow download
     may take as long as it needs, and one that stalls halfway doesn't hang. */
  function load(path) {
    var stop = new AbortController()
    var timer
    function alive() {
      clearTimeout(timer)
      timer = setTimeout(function () { stop.abort() }, 20000)
    }
    alive()
    return fetch(path, { cache: 'no-store', credentials: 'same-origin', signal: stop.signal }).then(function (response) {
      var reader = response.body.getReader()
      var parts = []
      function read() {
        alive()
        return reader.read().then(function (part) {
          if (part.done) return { response: response, body: new Blob(parts, { type: response.headers.get('Content-Type') || '' }) }
          parts.push(part.value)
          return read()
        })
      }
      return read()
    }).finally(function () { clearTimeout(timer) })
  }

  /* Waits before the next try. A tap or returning signal ends the wait, and one
     that came during the last try (`since` it began) means there is none. */
  var waiting = []
  var wakes = 0
  function pause(since) {
    if (wakes !== since) return Promise.resolve()
    return new Promise(function (go) { waiting.push(go); setTimeout(go, 20000) })
  }
  function wake() { wakes++; waiting.splice(0).forEach(function (go) { go() }) }
  addEventListener('online', wake)

  /* ---- photos ---- */

  function show(id) {
    var url = urls[id + '/full'] || urls[id + '/small']
    all('[data-photo="' + id + '"]').forEach(function (box) {
      var image = box.querySelector('img')
      if (url) {
        if (!image) {
          image = document.createElement('img')
          image.alt = ''
          box.prepend(image)
        }
        if (image.src !== url) image.src = url
        box.classList.add('shown')
        return
      }
      var note = box.querySelector('.wait')
      if (!note) return
      note.textContent = ''
      if (!navigator.onLine && looked && !kept[id + '/small'] && !kept[id + '/full']) {
        note.textContent = 'This photo is not saved. Follow the words.'
      } else if (!failed[id]) {
        note.textContent = 'Photo loading. Follow the words.'
      } else {
        var again = document.createElement('button')
        again.type = 'button'
        again.textContent = 'Photo did not load. Tap to try again.'
        again.addEventListener('click', function () { failed[id] = false; show(id); wake() })
        note.append(again)
      }
    })
  }

  function showAll() { all('[data-photo]').forEach(function (box) { show(box.dataset.photo) }) }
  addEventListener('online', showAll)
  addEventListener('offline', showAll)

  function done(task, body) {
    urls[task] = URL.createObjectURL(body)
    show(task.split('/')[0])
  }

  function photo(task) {
    var saved = cache && kept[task] ? cache.match(savedKey(task)).catch(nothing) : Promise.resolve()
    return saved.then(function (hit) {
      if (hit) return hit.blob().then(function (body) { done(task, body) })
      return load(data.photos + task + '.jpg').then(function (got) {
        if (got.response.status >= 400) broken[task] = true
        if (got.response.status === 404) askAbout(task)
        if (got.response.status !== 200 || got.body.type.indexOf('image/') !== 0) throw new Error('photo ' + got.response.status)
        done(task, got.body)
        /* The day it has to go, in case the page that says so is never saved. */
        return keep(savedKey(task), new Response(got.body, { headers: { 'Content-Type': 'image/jpeg', 'X-Wayfinder-Offline-Until': data.until } }))
          .then(function () { kept[task] = true }, nothing)
      })
    })
  }

  /* A photo that is gone means the map has changed, or that the link has ended. */
  var askedAbout = {}
  var checkedAt = -Infinity
  function askAbout(task) {
    if (preview || over || askedAbout[task] || Date.now() - checkedAt < 10000) return
    checkedAt = Date.now()
    refreshPage().then(function () { askedAbout[task] = true; tell() }, nothing)
  }

  /* Whatever is on the phone already comes first, then what the copy can't do
     without, and the place on screen before the others. The large photos only
     make it sharper. A photo that failed for lack of signal keeps its place,
     and one that our server can't give goes last, so it never holds up the rest. */
  var broken = {}
  var queue = tasks.slice()
  var essential = {}
  tasks.slice(0, needed).forEach(function (task) { essential[task] = true })
  function next() {
    var route = document.querySelector('.route:target')
    var here = route ? all('[data-photo]', route).map(function (box) { return box.dataset.photo }) : []
    var best = -1
    var score = Infinity
    queue.forEach(function (task, i) {
      var at = here.indexOf(task.split('/')[0])
      var rank = (at < 0 ? 1000 + tasks.indexOf(task) : at) +
        (broken[task] ? 30000 : kept[task] ? 0 : essential[task] ? 10000 : 20000)
      if (rank < score) { score = rank; best = i }
    })
    return best < 0 ? null : queue.splice(best, 1)[0]
  }

  function worker() {
    var task = next()
    if (!task) return Promise.resolve()
    var id = task.split('/')[0]
    var tries = 0
    function attempt() {
      return photo(task).then(function () { failed[id] = false }, function () {
        failed[id] = true
        show(id)
        if (++tries >= 3) { queue.push(task); throw new Error('gave up for now') }
        return wait(tries * 2000).then(attempt)
      })
    }
    return attempt().then(function () { tell(); return worker() })
  }

  /* Keeps going until every photo is here, however bad the signal. Three at a
     time: more would only share the signal with photos nobody needs yet. */
  var loading = null
  function loadPhotos() {
    if (loading) { wake(); return loading }
    function round() {
      var since = wakes
      return Promise.all([worker(), worker(), worker()].map(function (job) { return job.catch(nothing) })).then(function () {
        tell()
        if (queue.length) return pause(since).then(round)
        loading = null
      })
    }
    loading = round()
    return loading
  }

  /* ---- the copy on this phone ---- */

  /* Something counts as saved once it can be read back, from a copy that is
     still there: one that was deleted takes and gives things as if it were. */
  function keep(key, response) {
    var copy = cache
    if (!copy) return Promise.reject(new Error('nowhere to keep it'))
    return copy.put(key, response).then(function () { return copy.match(key) }).then(function (hit) {
      if (!hit) throw new Error('not kept')
      return caches.has(data.cache)
    }).then(function (isThere) {
      if (isThere) return
      forgetCopy()
      throw new Error('the copy is gone')
    }).catch(function (error) {
      if (cache) { cache = null; full = true } /* what is in it already stays */
      throw error
    })
  }

  function forgetCopy() {
    cache = null
    stored = false
    kept = {}
  }

  /* Some browsers have no `caches`, and some throw when asked for it. */
  function dropCopy() {
    forgetCopy()
    return Promise.resolve().then(function () { return caches.delete(data.cache) }).catch(nothing)
  }

  function openCopy() {
    var open = window.caches && 'serviceWorker' in navigator ? caches.open(data.cache) : Promise.reject(new Error('no storage'))
    return open.then(function (c) {
      cache = c
      return Promise.all([cache.match(PAGE)].concat(tasks.map(function (task) {
        return cache.match(savedKey(task)).then(function (hit) { if (hit) kept[task] = true })
      })))
    }).then(function (found) {
      var page = found[0]
      /* One whose day is over doesn't open any more. */
      if (!page || Date.now() >= Number(page.headers.get('X-Wayfinder-Offline-Until'))) return
      stored = page.headers.get('X-Wayfinder-Version') === data.version
      savedAt = Number(page.headers.get('X-Saved-At')) || 0
      /* The service worker may have fetched and stored this very page a moment ago. */
      heard = stored && navigator.onLine && Date.now() - savedAt < 30000
    }).catch(function () { cache = null }).then(function () {
      looked = true
      if (!navigator.onLine) showAll()
    })
  }

  /* The service worker that opens the copy. */
  var forbidden = 0
  function startOpener() {
    return navigator.serviceWorker.register('/s/sw.js', { scope: '/s/', updateViaCache: 'none' })
      .then(function () { return navigator.serviceWorker.ready })
      .then(function () { works = true; tell() })
      .catch(function (error) {
        /* Either this browser never allows it, so nothing kept here could be opened,
           or a Wi-Fi sign-in page came instead. That passes, and then our page comes
           through too. Anything else can work next time. */
        if (error.name !== 'SecurityError') return
        return wait(1500).then(function () {
          if (!heard) return
          return ++forbidden < 3 ? startOpener() : dropCopy().then(tell)
        })
      })
  }

  /* The page itself and its opener. Asks again until the copy has both. */
  function savePage() {
    if (!cache && !stored) return Promise.resolve()
    var since = wakes
    var opener = works ? Promise.resolve() : startOpener()
    var page = heard ? Promise.resolve() : refreshPage().then(function () { heard = true; silent = false }, function () { silent = true }).then(tell)
    return Promise.all([page, Promise.race([opener, wait(20000)])]).then(function () {
      if (!heard || !works) return pause(since).then(savePage)
    })
  }

  function refreshPage() {
    return load(home).then(function (got) {
      var h = got.response.headers
      if (h.get('X-Wayfinder-Link') === 'ended') {
        return dropCopy().then(function () {
          /* It ran out while somebody is reading this. Only a link that was turned off stops at once. */
          if (Number(h.get('X-Wayfinder-Time')) >= Number(data.until) && Date.now() - openedAt < 36e5) {
            over = true
            queue = []
            return tell()
          }
          location.reload()
          return new Promise(nothing)
        })
      }
      /* A Wi-Fi sign-in page or an error page is not ours: never keep it. */
      if (got.response.status !== 200 || got.response.redirected || h.get('X-Wayfinder') !== '1') throw new Error('not our page')
      updated = h.get('X-Wayfinder-Version') !== data.version
      var headers = new Headers(h)
      headers.delete('Content-Encoding') /* the body is already unpacked */
      headers.set('X-Saved-At', String(Date.now()))
      return keep(PAGE, new Response(got.body, { headers: headers })).then(function () {
        savedAt = Date.now()
        stored = true
        if (updated) return new Response(got.body).text().then(addPhotosOf)
      }, nothing)
    })
  }

  /* A newer version can show photos this one doesn't have. They are fetched
     too, so that the new copy is as complete as the old one was. */
  function addPhotosOf(page) {
    var newer = new DOMParser().parseFromString(page, 'text/html').body.dataset
    JSON.parse(newer.save).slice(0, Number(newer.needed)).forEach(function (task) {
      if (tasks.indexOf(task) >= 0) return
      essential[task] = true
      tasks.push(task)
      queue.push(task)
    })
  }

  /* This page opens again without signal. */
  function opens() { return stored && works && !wrongDate }

  function isSaved() {
    return opens() && tasks.slice(0, needed).every(function (task) { return kept[task] })
  }

  /* On a place somebody opened before the whole map was saved: whether its
     own photos have come, so that nobody walks out of signal without them. */
  function tellHere(route) {
    var ids = all('.photo', route).map(function (box) { return box.dataset.photo })
    var count = function (where) { return ids.filter(function (id) { return where[id + '/small'] || where[id + '/full'] }).length }
    if (count(urls) < ids.length) {
      if (silent || !navigator.onLine) return say('') /* each missing photo says so itself */
      return say('Getting the photos for this: ' + count(urls) + ' of ' + ids.length + '. Wait for them before you go.', 'here')
    }
    sayBriefly(opens() && count(kept) === ids.length
      ? 'Saved. You can go now, even with no signal.'
      : 'All photos are here. You can go now, but keep this page open.')
  }

  /* On a place too, but not in the way for long. */
  function sayBriefly(text) {
    if (!status || status.dataset.text === text) return
    say(text, 'here')
    setTimeout(function () { if (status.dataset.text === text) status.className = 'status' }, 8000)
  }

  /* Leaves this page only for one that is there. Without signal, and with no
     copy to open, the browser would show an error instead of the directions. */
  function showNew(event) {
    var button = event.currentTarget
    if (opens()) return location.reload()
    if (button.dataset.busy) return
    button.dataset.busy = '1'
    button.textContent = 'Getting the new one'
    load(home).then(function (got) {
      var h = got.response.headers
      if (h.get('X-Wayfinder') !== '1' && h.get('X-Wayfinder-Link') !== 'ended') throw new Error('not our page')
      location.reload()
    }).catch(function () {
      button.dataset.busy = ''
      button.textContent = 'No signal for the new one. Try again'
    })
  }

  /* One line that is true at every moment, whatever has worked so far. */
  var calm = null /* the whole map was saved before this place was opened */
  function tell() {
    if (preview || (removed && !updated && !over)) return
    if (over) return sayBriefly('This link has ended. Keep this page open until you are done.')
    var route = document.querySelector('.route:target')
    if (calm === null) calm = isSaved()
    if (updated) {
      say('This map has changed since ' + (stored ? 'it was saved' : 'you opened it') + '. ', 'changed')
      if (status.querySelector('button')) return
      var button = document.createElement('button')
      button.type = 'button'
      button.textContent = 'Show the new one'
      button.addEventListener('click', showNew)
      return status.append(button)
    }
    if (route && !calm) return tellHere(route)
    if (!cache && !isSaved()) {
      return say(full
        ? 'This phone has no room to save the map. Keep this page open.'
        : 'Not saved on this phone. Keep this page open, or open the link in Safari or Chrome.')
    }
    if (wrongDate) {
      return say('Not saved, because the date on this phone looks wrong. Keep this page open.')
    }
    var have = tasks.slice(0, needed).filter(function (task) { return kept[task] }).length
    var noSignal = silent || !navigator.onLine
    if (isSaved()) {
      if (forget) forget.hidden = false
      if (heard) return say('Saved on this phone. Works with no signal until ' + ending(new Date(Number(data.until))) + '.')
      var saved = new Date(savedAt)
      var isOld = Date.now() - savedAt > 7 * 864e5
      return say((noSignal ? 'No signal. ' : '') + 'This is the copy saved ' + (isToday(saved) ? 'today at ' + clock(saved) : 'on ' + day(saved)) + '.' +
        (isOld ? ' Some things may have changed.' : ''), isOld ? 'old' : '')
    }
    if (noSignal) {
      return say(opens()
        ? 'No signal. ' + have + ' of ' + needed + ' photos saved. The words still work.'
        : 'No signal, and not saved yet. Keep this page open.')
    }
    say((have < needed ? 'Saving photos: ' + have + ' of ' + needed + '.' : 'Almost saved.') + ' You can tap a place now.')
  }

  /* Photos that neither this version of the map nor a newer one uses. */
  function tidy() {
    if (!cache) return
    var using = tasks.map(savedKey).concat(PAGE)
    return cache.keys().then(function (requests) {
      return Promise.all(requests.map(function (request) {
        if (cache && using.indexOf(new URL(request.url).pathname) < 0) return cache.delete(request)
      }))
    })
  }

  var forget = document.getElementById('forget')
  if (forget) forget.addEventListener('click', function () {
    removed = true
    stored = false
    queue = []
    dropCopy().then(function () {
      forget.hidden = true
      say('Removed from this phone. The link still works until it ends or is turned off.')
      status.scrollIntoView({ block: 'center' })
    })
  })

  /* ---- moving around ---- */

  var lock = null
  function stayAwake() {
    if (!navigator.wakeLock || document.visibilityState !== 'visible' || (lock && !lock.released)) return
    navigator.wakeLock.request('screen').then(function (l) { lock = l }, nothing)
  }

  var arrivedAt = 0
  function arrive() {
    var route = document.querySelector('.route:target')
    document.body.classList.toggle('at-place', !!route)
    calm = null
    if (looked) tell()
    if (!route) { if (lock) { lock.release().catch(nothing); lock = null } return }
    arrivedAt = Date.now()
    route.querySelector('h1').focus({ preventScroll: true })
    scrollTo(0, 0)
    stayAwake()
    wake()
  }
  addEventListener('hashchange', arrive)

  /* A tab can stay open for days. Coming back to it asks whether the link still
     works, and whether the map has changed. So does keeping it on screen, but
     that never takes away a map whose time ran out while somebody reads it. */
  var asked = openedAt
  function isOver() { return over || (!wrongDate && Date.now() > Number(data.until)) }
  function askAgain() {
    if (preview || document.visibilityState !== 'visible') return
    /* A link that ran out in the middle of a visit stays on screen for an hour from when it was opened. */
    if (isOver()) return Date.now() - openedAt > 36e5 && location.reload()
    if ((cache && !heard) || Date.now() - asked < 60000) return
    asked = Date.now()
    refreshPage().catch(nothing).then(loadPhotos)
  }
  setInterval(function () { if (!isOver()) askAgain() }, 240000)
  addEventListener('online', askAgain)
  document.addEventListener('visibilitychange', function () {
    if (lock) stayAwake()
    askAgain()
  })

  /* Links within a place scroll, so the back button still leads to the list. The
     second tap of a double tap on the list lands here, and must not skip the way. */
  all('[data-jump]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      event.preventDefault()
      if (Date.now() - arrivedAt < 700) return
      document.getElementById(link.getAttribute('href').slice(1)).scrollIntoView()
    })
  })

  /* "Last opened", for the manager. A real touch, because message apps and mail
     filters open links on their own. Without signal, the next touch tries again. */
  var telling = false
  function opened(event) {
    if (!event.isTrusted || telling) return
    telling = true
    fetch(home + '/opened', { method: 'POST', keepalive: true, credentials: 'omit' }).then(function (answer) {
      telling = answer.ok
    }, function () { telling = false })
  }

  if (location.hash) arrive()
  showAll()
  if (preview) { loadPhotos(); return }
  if (data.mode === 'link') {
    addEventListener('pointerdown', opened, true)
    addEventListener('keydown', opened, true)
  }
  openCopy().then(function () {
    tell()
    savePage().then(loadPhotos)
    return loadPhotos()
  }).then(tidy)
})()
