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
  var cache = null
  var urls = {}
  var failed = {}
  var all = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)) }
  var wait = function (ms) { return new Promise(function (done) { setTimeout(done, ms) }) }
  var savedKey = function (task) { return '/s/_saved/' + task + '.jpg' }

  function say(text, button, action) {
    if (!status || status.dataset.text === text) return
    status.dataset.text = text
    status.textContent = text
    if (button) {
      var b = document.createElement('button')
      b.type = 'button'
      b.textContent = button
      b.addEventListener('click', action)
      status.append(' ', b)
    }
  }

  function when(time) {
    var date = new Date(time)
    var clock = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    return date.toDateString() === new Date().toDateString()
      ? 'today at ' + clock
      : 'on ' + date.toLocaleDateString([], { month: 'long', day: 'numeric' })
  }

  /* fetch with a time limit that also covers a download that stalls halfway */
  function load(path, ms) {
    var stop = new AbortController()
    var timer = setTimeout(function () { stop.abort() }, ms)
    return fetch(path, { cache: 'no-store', credentials: 'same-origin', signal: stop.signal })
      .then(function (response) { return response.blob().then(function (body) { return { response: response, body: body } }) })
      .finally(function () { clearTimeout(timer) })
  }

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
      if (!failed[id]) {
        note.textContent = 'Photo loading. Follow the words.'
      } else if (!navigator.onLine) {
        note.textContent = 'This photo is not saved. Follow the words.'
      } else {
        var again = document.createElement('button')
        again.type = 'button'
        again.textContent = 'Photo did not load. Tap to try again.'
        again.addEventListener('click', function () { failed[id] = false; show(id); wake() })
        note.append(again)
      }
    })
  }

  function done(task, body) {
    urls[task] = URL.createObjectURL(body)
    show(task.split('/')[0])
  }

  function photo(task) {
    var stored = cache ? cache.match(savedKey(task)).catch(function () {}) : Promise.resolve()
    return stored.then(function (hit) {
      if (hit) return hit.blob().then(function (body) { done(task, body) })
      return load(data.photos + task + '.jpg', 45000).then(function (got) {
        if (got.response.status !== 200 || got.body.type.indexOf('image/') !== 0) throw new Error('photo ' + got.response.status)
        done(task, got.body)
        if (!cache) return
        return cache.put(savedKey(task), new Response(got.body, { headers: { 'Content-Type': 'image/jpeg' } }))
          .catch(function () { cache = null; full = true })
      })
    })
  }

  var full = false /* the phone has no room left */
  var queue = tasks.slice()
  var alarm = null
  function wake() { if (alarm) alarm() }
  addEventListener('online', wake)

  /* The place on screen first, its small photos before anything large. */
  function next() {
    var route = document.querySelector('.route:target')
    var here = route ? all('[data-photo]', route).map(function (box) { return box.dataset.photo }) : []
    var best = -1
    var score = Infinity
    queue.forEach(function (task, i) {
      var parts = task.split('/')
      var rank = i + (here.indexOf(parts[0]) < 0 ? 10000 : 0) + (parts[1] === 'full' && i >= needed ? 1000 : 0)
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
    return attempt().then(function () { progress(); return worker() })
  }

  function progress() {
    var have = tasks.slice(0, needed).filter(function (task) { return urls[task] }).length
    if (have < needed && navigator.onLine && cache) say('Saving to this phone: ' + have + ' of ' + needed + ' photos')
  }

  /* Keeps going until every photo is here, however bad the signal. */
  function loadPhotos() {
    return Promise.all([worker(), worker(), worker()].map(function (job) { return job.catch(function () {}) })).then(function () {
      if (!queue.length) return
      settle()
      return new Promise(function (go) { alarm = go; setTimeout(go, 20000) }).then(function () { alarm = null; return loadPhotos() })
    })
  }

  /* ---- the copy on this phone ---- */

  var stored = false
  var savedAt = 0
  var updated = false

  function refreshPage() {
    return load(home, 25000).then(function (got) {
      var h = got.response.headers
      if (h.get('X-Wayfinder-Link') === 'ended') return caches.delete(data.cache).then(function () { location.reload() })
      /* A Wi-Fi sign-in page or an error page is not ours: never keep it. */
      if (got.response.status !== 200 || got.response.redirected || h.get('X-Wayfinder') !== '1') throw new Error('not our page')
      updated = h.get('X-Wayfinder-Version') !== data.version
      var headers = new Headers(h)
      headers.delete('Content-Encoding') /* the body is already unpacked */
      savedAt = Date.now()
      headers.set('X-Saved-At', String(savedAt))
      return cache.put('/s/_saved/page', new Response(got.body, { headers: headers })).then(function () { stored = true })
    })
  }

  function worked() {
    return 'serviceWorker' in navigator
      ? Promise.race([navigator.serviceWorker.ready.then(function () { return true }), wait(8000).then(function () { return false })])
      : Promise.resolve(false)
  }

  /* Says "saved" only after reading every needed piece back. */
  function settle() {
    if (preview) return Promise.resolve()
    if (!cache) {
      say(full ? 'This phone has no room to save the map. Keep this page open.' : 'Not saved on this phone. Keep this page open, or open the link in Safari or Chrome.')
      return Promise.resolve()
    }
    var keys = tasks.slice(0, needed).map(savedKey)
    return Promise.all(keys.map(function (key) { return cache.match(key) })).then(function (hits) {
      var have = hits.filter(Boolean).length
      return worked().then(function (active) {
        if (updated) return say('This map has changed since it was saved.', 'Show the new one', function () { location.reload() })
        if (!stored || !active || have < needed) {
          if (!navigator.onLine) return say('No signal. ' + have + ' of ' + needed + ' photos saved. The words still work.')
          return say(have + ' of ' + needed + ' photos saved. Keep this page open until the rest arrive.')
        }
        if (offline) {
          return say(Date.now() - savedAt > 7 * 864e5
            ? 'No signal. This copy was saved ' + when(savedAt) + '. Some things may have changed.'
            : 'No signal. This is the copy saved ' + when(savedAt) + '.')
        }
        status.dataset.saved = 'yes'
        say('Saved on this phone. Works with no signal.')
        if (forget) forget.hidden = false
      })
    }).catch(function () { say('Not saved on this phone. Keep this page open.') })
  }

  /* Photos a newer version of the map no longer uses. */
  function tidy() {
    var keep = tasks.map(savedKey)
    return cache.keys().then(function (requests) {
      return Promise.all(requests.map(function (request) {
        var path = new URL(request.url).pathname
        if (path !== '/s/_saved/page' && keep.indexOf(path) < 0) return cache.delete(request)
      }))
    })
  }

  var offline = false
  function keepCopy() {
    var open = window.caches && 'serviceWorker' in navigator ? caches.open(data.cache) : Promise.reject(new Error('no storage'))
    return open.then(function (c) {
      cache = c
      navigator.serviceWorker.register('/s/sw.js', { scope: '/s/', updateViaCache: 'none' }).catch(function () {})
      return cache.match('/s/_saved/page').then(function (page) {
        if (page) {
          stored = page.headers.get('X-Wayfinder-Version') === data.version
          savedAt = Number(page.headers.get('X-Saved-At')) || 0
        }
        progress()
        /* The worker may have stored this very page a moment ago. */
        if (stored && Date.now() - savedAt < 30000) { offline = !navigator.onLine; return }
        return refreshPage().catch(function () { offline = true })
      })
    }).catch(function () { cache = null })
  }

  var forget = document.getElementById('forget')
  if (forget) forget.addEventListener('click', function () {
    caches.delete(data.cache).then(function () {
      cache = null
      queue = []
      forget.hidden = true
      status.dataset.saved = ''
      say('Removed from this phone. The link still works until it ends or is turned off.')
      status.scrollIntoView({ block: 'center' })
    })
  })

  /* ---- moving around ---- */

  var lock = null
  function stayAwake() {
    if (!navigator.wakeLock || document.visibilityState !== 'visible' || (lock && !lock.released)) return
    navigator.wakeLock.request('screen').then(function (l) { lock = l }, function () {})
  }

  function arrive() {
    var route = document.querySelector('.route:target')
    if (!route) { if (lock) { lock.release().catch(function () {}); lock = null } return }
    route.querySelector('h1').focus({ preventScroll: true })
    scrollTo(0, 0)
    stayAwake()
    wake()
  }
  addEventListener('hashchange', arrive)

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return
    if (lock) stayAwake()
    /* A tab left open for weeks must not outlive its link. */
    if (data.until && Date.now() > Number(data.until) && Date.now() - openedAt > 36e5) location.reload()
  })

  /* Links within a place scroll, so the back button still leads to the list. */
  all('[data-jump]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      event.preventDefault()
      document.getElementById(link.getAttribute('href').slice(1)).scrollIntoView()
    })
  })

  /* "Last opened", for the manager. A real touch, because message apps and mail
     filters open links on their own. */
  function opened(event) {
    if (!event.isTrusted) return
    removeEventListener('pointerdown', opened, true)
    removeEventListener('keydown', opened, true)
    fetch(home + '/opened', { method: 'POST', keepalive: true, credentials: 'omit' }).catch(function () {})
  }

  if (location.hash) arrive()
  all('[data-photo]').forEach(function (box) { show(box.dataset.photo) })
  if (preview) { loadPhotos(); return }
  if (data.mode === 'link') {
    addEventListener('pointerdown', opened, true)
    addEventListener('keydown', opened, true)
  }
  keepCopy().then(loadPhotos).then(settle).then(function () { if (cache) return tidy() })
})()
