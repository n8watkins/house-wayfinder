import { ageSavedCopy, changeSavedCopy, expect, expectPhotosDrawn, signalReturns, test, withDatabase } from './support'

/** What a maintenance person meets: a link, on a phone, with whatever signal there is. */

const SAVED = 'Saved on this phone. Works with no signal until'
/** An hour old can also be yesterday. */
const COPY = /This is the copy saved (?:today at|on) /
const path = (url: string) => new URL(url).pathname
const token = (url: string) => path(url).split('/')[2]!

test('one tap from the link to the way to the water shutoff', async ({ page, manager }) => {
  const { url } = await manager.link(await manager.exampleHome())
  await page.goto(url!)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Emergency shutoffs')
  await expect(page.locator('#home .sign b')).toHaveText(['Water shutoff', 'Gas shutoff', 'Electrical panel'])

  await page.getByRole('link', { name: /Water shutoff/ }).click()
  const water = page.locator('#water')
  await expect(water.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(page.locator('#home')).toBeHidden()
  await expect(water.locator('.do').first()).toContainText('Start at the front door')
  await expect(water.locator('.arrived')).toHaveText('This is it: Water shutoff')
  await expect(water.locator('.step').last().locator('.ring')).toHaveCount(1)
  await expect(water.getByRole('link', { name: 'Stuck? Call Dana' })).toHaveAttribute('href', 'tel:5055550148')
  await expectPhotosDrawn(page, 'water')

  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Emergency shutoffs' })).toBeVisible()
})

test('the map shows the outside first, and a pin opens the way', async ({ page, manager }) => {
  await page.goto((await manager.link(await manager.exampleHome())).url!)
  const map = page.getByRole('group', { name: 'The home from above' })
  await expect(map.getByRole('radio', { name: 'Outside' })).toBeChecked()
  await expect(map.locator('.pin.gas')).toBeInViewport()
  await expect(map.locator('.pin.water')).toBeHidden()
  await expect(map.locator('.pin.alarm')).toHaveCount(0)

  await map.getByText('Main floor').click()
  await expect(map.locator('.pin.gas')).toBeHidden()
  await map.locator('.pin.water').click()
  await expect(page.locator('#water').getByRole('heading', { level: 1 })).toBeFocused()
  await expect(page.locator('#water-plan')).toContainText('On the map: Main floor')
})

test('a double tap on the list does not skip the way', async ({ page, manager }) => {
  await page.clock.install()
  await page.goto((await manager.link(await manager.exampleHome())).url!)
  await page.clock.pauseAt(new Date(Date.now() + 60_000))
  await page.getByRole('link', { name: /Water shutoff/ }).click()
  const jump = page.locator('#water [data-jump]').first()
  const scrolled = () => page.evaluate(() => scrollY)
  await jump.click()
  expect(await scrolled()).toBe(0)
  await page.clock.runFor(1000)
  await jump.click()
  expect(await scrolled()).toBeGreaterThan(200)
})

test('says that nothing is saved on a phone with the wrong date', async ({ page, manager }) => {
  await page.clock.setFixedTime(Date.now() + 400 * 864e5)
  await page.goto((await manager.link(await manager.exampleHome())).url!)
  await expect(page.locator('#status')).toHaveText('Not saved, because the date on this phone looks wrong. Keep this page open.')
})

test.describe('on a phone whose date is ahead', () => {
  test.use({ expectErrors: true })

  test('a place promises nothing, the page stays without signal, and a link that was turned off stops', async ({ page, manager }) => {
    await page.clock.install({ time: Date.now() + 8 * 864e5 })
    const home = await manager.exampleHome()
    const link = await manager.link(home)
    await page.goto(`${link.url!}#water`)
    await expect(page.locator('#status')).toHaveText('All photos are here. You can go now, but keep this page open.')
    const look = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.route('**/s/**', (route) => route.abort())
    await page.clock.runFor(65 * 60_000)
    await look()
    await expect(page.locator('#water .do').first()).toBeVisible()
    await page.unrouteAll()
    await manager.call('DELETE', `/api/homes/${home}/links/${link.id}`)
    await page.clock.runFor(4 * 60_000)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This link doesn’t work any more')
  })
})

test.describe('with bad signal', () => {
  test.use({ expectErrors: true })

  test('opens with no signal at all once it has been opened', async ({ page, context, manager, network }) => {
    const { url } = await manager.link(await manager.exampleHome())
    await page.goto(network.url + path(url!))
    await expect(page.locator('#status')).toContainText(SAVED)

    network.set('none')
    await context.setOffline(true)
    const fresh = await context.newPage()
    await fresh.goto(`${network.url}${path(url!)}`)
    await expect(fresh.locator('#status')).toContainText(COPY)
    for (const place of await fresh.locator('.home li a').all()) {
      const key = (await place.getAttribute('href'))!.slice(1)
      await place.click()
      await expectPhotosDrawn(fresh, key)
      await fresh.goBack()
    }
  })

  test('shows the saved copy at once when the signal is stuck', async ({ page, manager, network }) => {
    const { url } = await manager.link(await manager.exampleHome())
    await page.goto(network.url + path(url!))
    await expect(page.locator('#status')).toContainText(SAVED)
    await ageSavedCopy(page, 60)

    network.set('stuck')
    const started = Date.now()
    await page.reload({ waitUntil: 'commit' })
    await expect(page.locator('#status')).toContainText(COPY)
    await page.getByRole('link', { name: /Water shutoff/ }).click()
    await expectPhotosDrawn(page, 'water')
    // Photos included: nothing that is on the phone waits for the network.
    expect(Date.now() - started).toBeLessThan(5000)
  })

  test('shows the shutoffs while the rest of the page is still on its way', async ({ page, manager, network }) => {
    // Not the first map on this phone, so the service worker is in between.
    await page.goto(network.url + path((await manager.link(await manager.home())).url!))
    await expect(page.locator('#status')).toContainText(SAVED)
    const { url } = await manager.link(await manager.exampleHome())
    network.set('half')
    await page.goto(network.url + path(url!), { waitUntil: 'commit' })
    await expect(page.locator('#home .sign')).toHaveCount(3)
    await expect(page.locator('#home .sign.water')).toBeVisible()
    expect(await page.evaluate(() => document.readyState)).toBe('loading')
  })

  test('one lost request does not keep a map from being saved', async ({ page, manager, network }) => {
    const map = path((await manager.link(await manager.exampleHome())).url!)
    // The page opens, and then both things it needs besides the photos fail once.
    network.lose((asked, time) => (asked === '/s/sw.js' && time === 1) || (asked === map && time === 2))
    await page.goto(network.url + map)
    await expect(page.locator('#status')).toContainText('No signal, and not saved yet. Keep this page open.')
    await signalReturns(page)
    await expect(page.locator('#status')).toContainText(SAVED)

    network.set('none')
    await page.reload()
    await page.getByRole('link', { name: /Water shutoff/ }).click()
    await expectPhotosDrawn(page, 'water')
  })

  test('a Wi-Fi sign-in page neither replaces the saved copy nor removes it', async ({ page, manager, network }) => {
    const { url } = await manager.link(await manager.exampleHome())
    await page.goto(network.url + path(url!))
    await expect(page.locator('#status')).toContainText(SAVED)
    await ageSavedCopy(page, 5)

    for (const signal of ['portal', 'none'] as const) {
      network.set(signal)
      await page.reload()
      await expect(page.getByRole('heading', { level: 1, name: 'Emergency shutoffs' })).toBeVisible()
      await expect(page.locator('#status')).toContainText('No signal. This is the copy saved')
    }
  })

  test('the words are there before the photos, and a photo that failed can be asked for again', async ({ page, manager }) => {
    const { url } = await manager.link(await manager.exampleHome())
    await page.route('**/p/**', (route) => route.abort())
    await page.goto(`${url}#water`)
    await expect(page.locator('#water .do').first()).toContainText('Start at the front door')
    const again = page.locator('#water .photo').first().getByRole('button', { name: 'Photo did not load. Tap to try again.' })
    await expect(again).toBeVisible()
    await page.unroute('**/p/**')
    await again.click()
    await expectPhotosDrawn(page, 'water')
  })

  test('asks for three photos at a time, and for the large ones last', async ({ page, manager }) => {
    const { url } = await manager.link(await manager.exampleHome())
    let now = 0
    let most = 0
    const asked: string[] = []
    await page.route('**/p/**', async (route) => {
      asked.push(route.request().url())
      most = Math.max(most, ++now)
      await new Promise((done) => setTimeout(done, 60))
      now--
      await route.continue()
    })
    await page.goto(url!)
    await expect(page.locator('#status')).toContainText(SAVED)
    // More at once would only share one bar of signal between photos that are needed and ones that aren't yet.
    expect(most).toBe(3)
    const needed = await page.evaluate(() => Number(document.body.dataset.needed))
    const tasks = await page.evaluate(() => JSON.parse(document.body.dataset.save!) as string[])
    expect(asked.slice(0, needed).map((one) => one.split('/p/')[1]!.replace('.jpg', '')).sort()).toEqual(tasks.slice(0, needed).sort())
  })

  test('a place says when its photos have come, so nobody walks in without them', async ({ page, manager }) => {
    await page.clock.install()
    const { url } = await manager.link(await manager.exampleHome())
    let letGo = () => {}
    const held = new Promise<void>((done) => (letGo = done))
    let count = 0
    await page.route('**/p/**', async (route) => {
      if (++count > 2) await held
      await route.continue()
    })
    await page.goto(url!)
    const status = page.locator('#status')
    await expect(status).toHaveText(/^Saving photos: \d+ of \d+\. You can tap a place now\.$/)
    await page.getByRole('link', { name: /Water shutoff/ }).click()
    // Five steps and a floor plan.
    await expect(status).toHaveText(/^Getting the photos for this: \d of 6\. Wait for them before you go\.$/)
    await expect(status).toBeInViewport()
    letGo()
    await expect(status).toHaveText('Saved. You can go now, even with no signal.')
    await expect(status).toBeInViewport()
    await expectPhotosDrawn(page, 'water')
    // It has said so, and then gets out of the way.
    await page.clock.runFor(9000)
    await expect(status).toBeHidden()

    // Once everything is on the phone, the list says so and the places have nothing to add.
    await page.goBack()
    await expect(status).toContainText(SAVED)
    await page.getByRole('link', { name: /Electrical panel/ }).click()
    await expectPhotosDrawn(page, 'electrical')
    await expect(status).toBeHidden()
  })

  test('photos that failed are asked for again in the order of the way', async ({ page, manager }) => {
    const { url } = await manager.link(await manager.exampleHome())
    const asked: string[] = []
    let isGood = false
    await page.clock.install()
    await page.route('**/p/**', (route) => {
      if (!isGood) return route.abort()
      asked.push(route.request().url().split('/p/')[1]!.split('/')[0]!)
      return route.continue()
    })
    await page.goto(`${url}#water`)
    // Three tries each, and then it waits for signal.
    for (let i = 0; i < 5; i++) {
      await page.clock.runFor(4000)
      await page.waitForTimeout(100)
    }
    isGood = true
    await signalReturns(page)
    await expectPhotosDrawn(page, 'water')
    // The place itself, which is at the top of the page, then the front door and the way from there.
    const onPage = await page.locator('#water [data-photo]').evaluateAll((boxes) => boxes.map((box) => (box as HTMLElement).dataset.photo))
    expect(asked.slice(0, 3)).toEqual(onPage.slice(0, 3))
  })

  test('says which photo is missing once the signal is gone', async ({ page, context, manager, network }) => {
    const home = await manager.exampleHome()
    const valve = (await manager.read(home)).places.find(({ kind }) => kind === 'water')!.steps.at(-1)!.photoId!
    const map = path((await manager.link(home)).url!)
    network.lose((asked) => asked.includes(`/p/${valve}/`))
    await page.goto(`${network.url}${map}#water`)
    await expect(page.locator('#water .photo.shown')).toHaveCount((await page.locator('#water .photo').count()) - 1)
    await context.setOffline(true)
    await expect(page.locator(`#water .photo[data-photo="${valve}"]`)).toHaveText('This photo is not saved. Follow the words.')
  })

  test('says so when a map was never saved and there is no signal', async ({ page, manager, network }) => {
    const [first, second] = [await manager.link(await manager.exampleHome()), await manager.link(await manager.home())]
    await page.goto(network.url + path(first.url!))
    await expect(page.locator('#status')).toContainText(SAVED)
    network.set('none')
    await page.goto(network.url + path(second.url!))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('No signal, and this map is not saved on this phone')
  })

  test('a link that was turned off stops at once, and takes the saved copy with it', async ({ page, manager, network }) => {
    const home = await manager.exampleHome()
    const link = await manager.link(home)
    await page.goto(network.url + path(link.url!))
    await expect(page.locator('#status')).toContainText(SAVED)

    await manager.call('DELETE', `/api/homes/${home}/links/${link.id}`)
    // The page may notice by itself at the same moment and load again too, so the answer is asked for apart from that.
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This link doesn’t work any more')
    expect((await page.request.get(network.url + path(link.url!))).status()).toBe(410)
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual([])

    network.set('none')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('No signal, and this map is not saved on this phone')
  })

  const NOT_SAVED = 'Not saved on this phone. Keep this page open'
  /** What a private tab, the browser inside another app, or strict settings leave out. */
  const phones: [string, string, () => void][] = [
    ['that saves it', SAVED, () => {}],
    ['without service workers', NOT_SAVED, () => Reflect.deleteProperty(Navigator.prototype, 'serviceWorker')],
    ['without storage', NOT_SAVED, () => Object.defineProperty(window, 'caches', { value: undefined })],
    [
      'that refuses to save it',
      NOT_SAVED,
      () => void (ServiceWorkerContainer.prototype.register = () => Promise.reject(new DOMException('Not allowed', 'SecurityError'))),
    ],
  ]
  for (const [kind, status, limit] of phones) {
    test(`a page left open on a phone ${kind} hears that the map changed, and that its link was turned off`, async ({ page, manager }) => {
      await page.clock.install()
      await page.addInitScript(limit)
      const home = await manager.exampleHome()
      const link = await manager.link(home)
      await page.goto(link.url!)
      await expect(page.locator('#status')).toContainText(status)
      if (status === NOT_SAVED) expect(await page.evaluate(() => window.caches?.keys() ?? [])).toEqual([])

      const { id, ...place } = (await manager.read(home)).places.find(({ kind }) => kind === 'water')!
      await manager.call('PUT', `/api/homes/${home}/places/${id}`, { ...place, where: 'Moved: now in the garage' })
      await page.clock.runFor(61_000)
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))) // somebody comes back to it
      await expect(page.locator('#status')).toContainText('This map has changed since')
      await page.getByRole('button', { name: 'Show the new one' }).click()
      await expect(page.locator('#home .sign.water')).toContainText('Moved: now in the garage')

      // It also asks while it is on screen all the time.
      await expect(page.locator('#status')).toContainText(status)
      await manager.call('DELETE', `/api/homes/${home}/links/${link.id}`)
      await page.clock.runFor(4 * 60_000) // no further, or the request would have run out of time before it left
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('This link doesn’t work any more')
    })
  }

  test('photos that were saved without their page go when the link ends too', async ({ page, manager }) => {
    const home = await manager.exampleHome()
    await page.goto((await manager.link(home)).url!)
    await expect(page.locator('#status')).toContainText(SAVED)
    await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0]!)
      await cache.delete('/s/_saved/page')
      for (const request of await cache.keys()) {
        const photo = (await cache.match(request))!
        const headers = new Headers(photo.headers)
        if (!headers.has('X-Wayfinder-Offline-Until')) throw new Error('nobody would know when this photo has to go')
        headers.set('X-Wayfinder-Offline-Until', '1000')
        await cache.put(request, new Response(await photo.blob(), { headers }))
      }
    })
    await page.goto((await manager.link(home)).url!)
    await expect(page.locator('#status')).toContainText(SAVED)
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(1)
  })

  test('a link that runs out in the middle of a visit stays on screen for an hour', async ({ page, manager }) => {
    await page.clock.install()
    const link = await manager.link(await manager.exampleHome(), { days: 1 })
    const look = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    withDatabase((db) => db.prepare('UPDATE links SET expires_at = ? WHERE id = ?').run(Date.now() + 5 * 60_000, link.id))
    await page.goto(link.url!)
    await expect(page.locator('#status')).toContainText(SAVED)
    // The server ends it before the time this page knows. A photo still on its way would find out, and take that for a link that was turned off.
    const photosLeft = () =>
      page.evaluate(async () => {
        const cache = await caches.open(document.body.dataset.cache!)
        const saved = await Promise.all((JSON.parse(document.body.dataset.save!) as string[]).map((task) => cache.match(`/s/_saved/${task}.jpg`)))
        return saved.filter((photo) => !photo).length
      })
    await expect.poll(photosLeft).toBe(0)
    withDatabase((db) => db.prepare('UPDATE links SET expires_at = ? WHERE id = ?').run(Date.now() - 1000, link.id))

    await page.clock.fastForward(10 * 60_000)
    await look()
    await page.clock.runFor(1000)
    await expect(page.getByRole('heading', { level: 1, name: 'Emergency shutoffs' })).toBeVisible()
    await page.clock.fastForward(60 * 60_000)
    await look().catch(() => {}) // the page may load again before it can answer
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This link doesn’t work any more')
  })

  test('a link that runs out while somebody reads the saved copy stays on screen too', async ({ page, manager, network }) => {
    const link = await manager.link(await manager.exampleHome(), { days: 1 })
    await page.goto(network.url + path(link.url!))
    await expect(page.locator('#status')).toContainText(SAVED)
    await ageSavedCopy(page, 60)
    network.set('none')
    const end = Date.now() + 4000
    await changeSavedCopy(page, { 'X-Wayfinder-Offline-Until': String(end) })
    await page.reload()
    await page.evaluate((until) => (document.body.dataset.until = String(until)), end)
    await page.getByRole('link', { name: /Water shutoff/ }).click()
    withDatabase((db) => db.prepare('UPDATE links SET expires_at = ? WHERE id = ?').run(end, link.id))
    await page.waitForTimeout(4200)
    network.set('good')
    await signalReturns(page)
    await expect(page.locator('#status')).toHaveText('This link has ended. Keep this page open until you are done.')
    await expect(page.locator('#water .do').first()).toBeVisible()
    expect(await page.evaluate(() => caches.keys())).toEqual([])
  })

  test('left-over photos are not thrown away under a page that is saving itself', async ({ page, context, manager, network }) => {
    const { url } = await manager.link(await manager.exampleHome())
    await page.goto(network.url + path(url!))
    await expect(page.locator('#status')).toContainText(SAVED)
    // As after a first visit that was cut short: some photos, whose day is over, and no page or service worker.
    await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0]!)
      await cache.delete('/s/_saved/page')
      for (const request of await cache.keys()) {
        await cache.put(request, new Response(await (await cache.match(request))!.blob(), { headers: { 'X-Wayfinder-Offline-Until': '1000' } }))
      }
      for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister()
    })
    await page.goto('about:blank')
    // The page's own copy comes after the service worker has started.
    await context.route(network.url + path(url!), async (route) => {
      if (!route.request().isNavigationRequest()) await new Promise((resolve) => setTimeout(resolve, 1500))
      await route.continue()
    })
    await page.goto(network.url + path(url!))
    await expect(page.locator('#status')).toContainText(SAVED)
    network.set('none')
    await page.reload()
    await expect(page.locator('#home .sign.water')).toBeVisible()
  })

  test('asking for the new version without signal does not take the directions away', async ({ page, manager, network }) => {
    await page.clock.install()
    await page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, 'serviceWorker'))
    const home = await manager.exampleHome()
    await page.goto(`${network.url}${path((await manager.link(home)).url!)}#water`)
    await expect(page.locator('#status')).toContainText('keep this page open')
    const { id, ...place } = (await manager.read(home)).places.find(({ kind }) => kind === 'water')!
    await manager.call('PUT', `/api/homes/${home}/places/${id}`, { ...place, where: 'Moved: now in the garage' })
    await page.clock.runFor(4 * 60_000)
    const button = page.locator('#status button')
    await expect(button).toHaveText('Show the new one')
    network.set('none')
    await button.click()
    await expect(button).toHaveText('No signal for the new one. Try again')
    await expect(page.locator('#water .do').first()).toBeVisible()
    network.set('good')
    await button.click()
    await expect(page.locator('#home .sign.water')).toContainText('Moved: now in the garage')
  })

  test('a photo that was replaced while the page loads leads to the new version at once', async ({ page, manager }) => {
    const home = await manager.exampleHome()
    const { url } = await manager.link(home)
    const { id, ...place } = (await manager.read(home)).places.find(({ kind }) => kind === 'water')!
    const old = place.steps[1]!.photoId!
    let isReplaced = false
    await page.route(`**/p/${old}/*`, (route) => (isReplaced ? route.continue() : route.abort()))
    await page.goto(`${url!}#water`)
    await expect(page.getByRole('button', { name: 'Photo did not load. Tap to try again.' })).toBeVisible()
    const photoId = await manager.photo(home, 'hall')
    const places = (await manager.read(home)).places
    for (const { id: other, ...rest } of places) {
      const steps = rest.steps.map((step) => (step.photoId === old ? { ...step, photoId, mark: null } : step))
      await manager.call('PUT', `/api/homes/${home}/places/${other}`, { ...rest, steps })
    }
    expect(id).toBeTruthy()
    isReplaced = true
    await page.getByRole('button', { name: 'Photo did not load. Tap to try again.' }).first().click()
    await expect(page.getByRole('button', { name: 'Show the new one' })).toBeVisible()
  })

  test('one Wi-Fi sign-in page instead of the service worker does not keep a map from being saved', async ({ page, manager, network }) => {
    const { url } = await manager.link(await manager.exampleHome())
    network.lose((asked, time) => asked === '/s/sw.js' && time === 1)
    let first = true
    await page.context().route('**/s/sw.js', (route) => {
      if (!first) return route.continue()
      first = false
      return route.fulfill({ contentType: 'text/html', body: '<h1>Welcome to Guest Wi-Fi</h1>' })
    })
    await page.goto(network.url + path(url!))
    await expect(page.locator('#status')).toContainText(SAVED, { timeout: 40_000 })
  })

  test('says saved when only the large photos had no room', async ({ page, manager }) => {
    const { url } = await manager.link(await manager.exampleHome())
    await page.addInitScript(() => {
      const put = Cache.prototype.put
      Cache.prototype.put = function (key, response) {
        const needed = JSON.parse(document.body.dataset.save!).slice(0, Number(document.body.dataset.needed)) as string[]
        const isLarge = String(key).endsWith('.jpg') && !needed.some((task) => String(key).includes(task))
        return isLarge ? Promise.reject(new DOMException('Full', 'QuotaExceededError')) : put.call(this, key, response)
      }
    })
    await page.goto(url!)
    await expect(page.locator('#status')).toContainText(SAVED)
    await expect(page.getByRole('button', { name: 'Remove from this phone' })).toBeVisible()
  })

  test('a link that has run out stops, online and offline', async ({ page, manager, network }) => {
    const link = await manager.link(await manager.exampleHome(), { days: 1 })
    await page.goto(network.url + path(link.url!))
    await expect(page.locator('#status')).toContainText(SAVED)

    // The phone stays without signal until after the end: its own clock decides.
    network.set('none')
    await changeSavedCopy(page, { 'X-Wayfinder-Offline-Until': String(Date.now() - 1000) })
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('No signal, and this map is not saved on this phone')
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual([])

    // And the server's clock decides for everyone else.
    withDatabase((db) => db.prepare('UPDATE links SET expires_at = ? WHERE id = ?').run(Date.now() - 1000, link.id))
    network.set('good')
    expect((await page.reload())!.status()).toBe(410)
    expect((await page.request.get(`${network.url}${path(link.url!)}/p/x/full.jpg`)).status()).toBe(404)
  })

  test('saves the new version whole when the map changed after it was saved', async ({ page, manager, network }) => {
    const home = await manager.exampleHome()
    const { url } = await manager.link(home)
    await page.goto(network.url + path(url!))
    await expect(page.locator('#status')).toContainText(SAVED)

    const water = (await manager.read(home)).places.find(({ kind }) => kind === 'water')!
    const { id, ...place } = water
    const photoId = await manager.photo(home, 'plan-main')
    const steps = [...place.steps, { id: 'new', text: 'It moved to here.', photoId, mark: null }]
    await manager.call('PUT', `/api/homes/${home}/places/${id}`, { ...place, where: 'Moved: now in the garage', steps })
    await ageSavedCopy(page, 5)

    // Too slow to wait for, so the saved copy opens; then the signal gets better.
    network.set('stuck')
    await page.reload({ waitUntil: 'commit' })
    await expect(page.locator('#home .sign.water')).toContainText(water.where)
    await page.getByRole('link', { name: /Water shutoff/ }).click()
    // The signal is back while the last request still hangs. That one fails, and the page doesn't wait before it asks again.
    await signalReturns(page)
    network.set('good')
    // Said on the way there too: following old directions is worse than being interrupted.
    await expect(page.getByText('This map has changed since it was saved.')).toBeVisible()
    await expect.poll(() => page.evaluate(async (photo) => !!(await caches.match(`/s/_saved/${photo}/small.jpg`)), photoId)).toBe(true)

    // The signal goes again before anyone looks at it.
    network.set('none')
    await page.getByRole('button', { name: 'Show the new one' }).click()
    await expect(page.locator('#water .do').last()).toContainText('It moved to here.')
    await expect(page.locator('#home .sign.water')).toContainText('Moved: now in the garage')
    await expectPhotosDrawn(page, 'water')
  })
})

test('can be taken off the phone again', async ({ page, manager }) => {
  const { url } = await manager.link(await manager.exampleHome())
  await page.goto(url!)
  await page.getByRole('button', { name: 'Remove from this phone' }).click()
  await expect(page.locator('#status')).toContainText('Removed from this phone.')
  expect(await page.evaluate(() => caches.keys())).toEqual([])
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('still shows the way, photos included', async ({ page, manager }) => {
    const { url } = await manager.link(await manager.exampleHome())
    await page.goto(url!)
    expect(await page.locator('#status').innerText()).toBe('Keep this page open. It can’t be saved on this phone.')
    await page.getByRole('link', { name: /Water shutoff/ }).click()
    await expect(page.locator('#water .do').first()).toBeVisible()
    await expect(page.locator('#home')).toBeHidden()
    await expect(page.locator('#water .photo img').first()).toBeVisible()
  })
})

test('counts as opened when a person touches it, not when an app looks at it', async ({ page, manager }) => {
  const home = await manager.exampleHome()
  const link = await manager.link(home)
  const lastOpened = () => withDatabase((db) => (db.prepare('SELECT last_opened_at FROM links WHERE id = ?').get(link.id) as { last_opened_at: number | null }).last_opened_at)

  await page.goto(link.url!)
  await expect(page.locator('#status')).toContainText(SAVED)
  expect(lastOpened()).toBeNull()
  await page.getByRole('link', { name: /Water shutoff/ }).click()
  await expect.poll(lastOpened).not.toBeNull()
})

test('the alarm is on a link only when the manager chose to show it', async ({ page, manager }) => {
  const home = await manager.exampleHome()
  const alarm = (await manager.read(home)).places.find(({ kind }) => kind === 'alarm')!
  const keypad = alarm.steps.at(-1)!.photoId!
  const [plain, withAlarm] = [await manager.link(home), await manager.link(home, { includeAlarm: true })]

  const body = async (url: string) => (await page.request.get(url)).text()
  expect(await body(plain.url!)).not.toContain(alarm.label)
  expect(await body(plain.url!)).not.toContain(keypad)
  expect((await page.request.get(`${plain.url}/p/${keypad}/full.jpg`)).status()).toBe(404)

  await page.goto(withAlarm.url!)
  await page.getByRole('link', { name: alarm.label }).click()
  await expect(page.getByRole('heading', { level: 1, name: alarm.label })).toBeVisible()
  expect((await page.request.get(`${withAlarm.url}/p/${keypad}/full.jpg`)).status()).toBe(200)
})

test('a link opens its own home and nothing else', async ({ page, manager }) => {
  const [mine, other] = [await manager.exampleHome(), await manager.exampleHome()]
  const { url } = await manager.link(mine)
  const photo = (await manager.read(other)).frontPhotoId!
  expect((await page.request.get(`${url}/p/${photo}/full.jpg`)).status()).toBe(404)

  const guess = await page.request.get(`/s/${token(url!).replace(/^./, (c) => (c === '0' ? '1' : '0'))}`)
  expect(guess.status()).toBe(404)
  expect(await guess.text()).toContain('This link doesn’t work any more')

  // A link that was mangled on the way here, by a mail program for one.
  const broken = await page.request.get('/s/%zz')
  expect(broken.status()).toBe(404)
  expect(await broken.text()).toContain('This link doesn’t work any more')
})

test('the example is open to everyone, at an address that can be read out', async ({ page }) => {
  await page.goto('/demo')
  await expect(page).toHaveURL(/\/s\/demo$/)
  await expect(page.locator('#status')).toContainText(SAVED)
  await page.getByRole('link', { name: /Water shutoff/ }).click()
  await expectPhotosDrawn(page, 'water')
})
