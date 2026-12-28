import type { Locator, Page } from '@playwright/test'
import { CAMERA, examplePhoto, withCameraDetails } from '../support/photos'
import { expect, expectPhotosDrawn, managerEmail, newestCode, signalReturns, test, withDatabase, type Manager } from './support'

/** What a manager does: map a home from one walk's photos, share it, and change their mind. */

/** Photos as a phone hands them over: with camera details, taken a few seconds apart. */
function walk(...names: string[]): { name: string; mimeType: string; buffer: Buffer }[] {
  const start = new Date(2026, 11, 20, 10, 0, 0).getTime()
  return names.map((name, i) => ({
    name: `IMG_${2041 + i}.jpg`,
    mimeType: 'image/jpeg',
    buffer: Buffer.from(withCameraDetails(examplePhoto(name), { taken: new Date(start + i * 9000) })),
  }))
}

const saved = (page: Page) => expect(page.locator('.bar [role=status]')).toHaveText('Saved')
const uploaded = (page: Page) => expect(page.getByText(/^Uploading photos|safe on this device/)).toHaveCount(0)
const place = (page: Page, name: string) => page.locator('main').getByRole('link', { name })

async function tapSpot(picture: Locator, x: number, y: number): Promise<void> {
  const { width, height } = (await picture.boundingBox())!
  await picture.click({ position: { x: width * x, y: height * y } })
}

async function openPlace(page: Page, manager: Manager, home: string, kind = 'water'): Promise<string> {
  const { id } = (await manager.read(home)).places.find((known) => known.kind === kind)!
  await page.goto(`/homes/${home}?place=${id}`)
  return id
}

test('maps a home from one walk, and the link leads there', { tag: '@desktop' }, async ({ page, context, browser }, { project }) => {
  // Sign in with a code.
  const email = managerEmail(project.name === 'desktop' ? 56 : 55)
  await page.goto('/homes')
  await expect(page).toHaveURL(/\/sign-in/)
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Email me a code' }).click()
  await page.getByLabel('6-digit code').fill(await newestCode(email))
  await page.getByRole('button', { name: 'Sign in' }).click()

  // A new home.
  await page.getByRole('link', { name: 'Add a home' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Test house')
  await page.getByLabel('Who should they call if they get stuck?').fill('Dana')
  await page.getByLabel('Their phone number').fill('505 555 0148')
  await page.getByRole('button', { name: 'Add home' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Test house' })).toBeVisible()

  // All the photos of the walk at once, handed over in the wrong order.
  const photos = walk('front', 'hall-stairs', 'stairs', 'lower-hall', 'utility', 'valve')
  await page.getByLabel('Choose the photos from your walk').setInputFiles([...photos].reverse())
  await expect(page.getByText('6 photos so far.')).toBeVisible()
  await uploaded(page)

  // They come back in the order they were taken: the first is the front door.
  await page.getByRole('button', { name: 'Choose its photo' }).click()
  await page.getByRole('button', { name: /^Photo 1 of 6, taken at 10:00/ }).click()
  await page.getByLabel('Which door is it?').fill('Start at the front door, the green one.')

  // The route is tapped together, then given words and a ring.
  await place(page, 'Water shutoff').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Water shutoff' })).toBeFocused()
  await page.getByLabel('Where is it, in one line?').fill('Lower level, utility room')
  await page.getByRole('button', { name: 'Choose photos' }).click()
  const tray = page.getByRole('dialog')
  for (const n of [2, 3, 4, 5, 6]) await tray.getByRole('button', { name: new RegExp(`^Photo ${n} of 6`) }).click()
  // The front door is step 1, so the numbers here are the ones the steps get.
  await expect(tray.getByRole('button', { name: /^Photo 2 of 6.*Chosen as number 2/ })).toBeVisible()
  await tray.getByRole('button', { name: 'Use 5 photos' }).click()
  const tip = page.getByText('Quicker than typing: tap the microphone on your keyboard and say it.')
  if (project.name === 'phone') await expect(tip).toBeInViewport({ ratio: 1 })
  else await expect(tip).toBeHidden()
  await expect(page.locator('.steps > li').nth(1)).toBeFocused() // the first one that needs words
  await page.getByRole('group', { name: 'Quick words for step 2' }).getByRole('button', { name: 'Go straight on' }).click()
  await expect(page.getByLabel('Directions for step 2')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Directions for step 3')).toBeFocused()
  await page.keyboard.type('Take the third door')
  await expect(page.getByText('Doors are easy to miscount.')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('Down the stairs')
  await expect(page.getByText('Doors are easy to miscount.')).toHaveCount(0)
  await page.getByLabel('Directions for step 6').fill('The red lever.')
  await tapSpot(page.getByRole('button', { name: /^Photo for step 6/ }), 0.4, 0.6)
  await page.getByLabel('What should they do there?').fill('Turn it a quarter turn.\nTell Dana.')
  await saved(page)

  // The link.
  await page.goBack()
  await page.getByRole('link', { name: 'Check and share' }).click()
  await page.getByLabel('Who is it for?').fill('Sam, plumber')
  await page.getByRole('button', { name: 'Make link' }).click()
  await expect(page.getByRole('heading', { name: 'Link ready' })).toBeVisible()
  const url = await page.locator('.ready a.url').innerText()
  // What gets copied is what is on the screen.
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('button', { name: 'Copy message and link' }).click()
  await expect(page.getByText('Copied')).toBeVisible()
  const message = await page.evaluate(() => navigator.clipboard.readText())
  expect(message).toMatch(/^Test house: how to get from the front door .* It works until \w+ \d+(?:, \d+)?\.\nhttp/)
  expect(message.split('\n')).toEqual([await page.locator('.ready .message p').innerText(), url])

  // Someone else opens it, on a phone that has never been here.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const theirs = await phone.newPage()
  await theirs.goto(url)
  await theirs.getByRole('link', { name: /Water shutoff/ }).click()
  await expect(theirs.locator('#water .do')).toHaveText([
    '1Start at the front door, the green one.', '2Go straight on', '3Down the stairs',
    '4Go on until you see this.', '5Go on until you see this.', '6The red lever.',
  ])
  await expect(theirs.locator('#water .notes li')).toHaveText(['Turn it a quarter turn.', 'Tell Dana.'])
  await expectPhotosDrawn(theirs, 'water')
  const ring = theirs.locator('#water .ring')
  expect(Number(await ring.getAttribute('cx')) / 960).toBeCloseTo(0.4, 1)
  expect(Number(await ring.getAttribute('cy')) / 720).toBeCloseTo(0.6, 1)

  // Where the photos were taken never left the manager's phone.
  const picture = await theirs.locator('#water .photo').first().getAttribute('data-photo')
  const stored = await (await context.request.get(`${url}/p/${picture}/full.jpg`)).body()
  expect(stored.includes('Exif')).toBe(false)
  expect(stored.includes(CAMERA)).toBe(false)
  await phone.close()
})

test('a code is refused where it is typed, and never reaches the server', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'alarm', label: 'Security alarm keypad' }])
  const id = await openPlace(page, manager, home, 'alarm')
  await expect(page.getByText('Show where the keypad is, never the code.')).toBeVisible()
  const sent: string[] = []
  page.on('request', (request) => request.method() === 'PUT' && sent.push(request.postData() ?? ''))

  const notes = page.getByLabel('What should they do there?')
  const stored = () => withDatabase((db) => (db.prepare('SELECT notes FROM places WHERE id = ?').get(id) as { notes: string }).notes)
  await notes.fill('Beeps for 30 seconds.')
  await notes.pressSequentially(' Code 48')
  await saved(page) // half a code could be anything
  await notes.pressSequentially('21')
  await expect(page.getByText('This looks like a code: “4821”. It was not saved.')).toBeVisible()
  await expect(notes).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('.bar [role=status]')).toHaveText('Not saved')
  expect(sent.join()).not.toContain('4821')
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('4821')
  expect(stored()).toBe('Beeps for 30 seconds.')

  // Going on would lose it without a word.
  await page.locator('.bar').getByRole('link').click()
  await expect(notes).toBeFocused()
  await expect(notes).toHaveValue('Beeps for 30 seconds. Code 4821')

  await notes.fill('Beeps for 30 seconds. Ask Dana for the code.')
  await expect(page.getByText('This looks like a code')).toHaveCount(0)
  await expect.poll(stored).toBe('Beeps for 30 seconds. Ask Dana for the code.')

  // The way out of the home itself waits too, also before the message has appeared.
  await page.locator('.bar').getByRole('link').click()
  const door = page.getByLabel('Which door is it?')
  await door.fill('Side door, let yourself in with 4821')
  await page.getByRole('link', { name: 'All homes' }).click()
  await expect(door).toBeFocused()
  await expect(page.getByText('This looks like a code: “4821”. It was not saved.')).toBeVisible()
  await door.fill('Side door')
  await page.getByRole('link', { name: 'All homes' }).click()
  await expect(page).toHaveURL(/\/homes$/)
  // It was saved on the way out, so the list doesn't say otherwise.
  expect((await manager.read(home)).frontText).toBe('Side door')
  await expect(page.getByText('only on this device')).toHaveCount(0)
})

test('the phone’s Back button does not throw away a refused line without a word', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
  await page.goto(`/homes/${home}`)
  await place(page, 'Water shutoff').click()
  const where = page.getByLabel('Where is it, in one line?')
  await where.fill('Garage, back wall. Code 1450')
  await page.goBack() // before the message has appeared
  await expect(where).toHaveValue('Garage, back wall. Code 1450')
  await expect(where).toBeFocused()
  await expect(page.getByText('This looks like a code: “1450”. It was not saved.')).toBeVisible()
  // Somebody who has read it can leave, and what could be saved was.
  await page.goBack()
  await expect(place(page, 'Water shutoff')).toContainText('No photos from the front door yet')
  await place(page, 'Water shutoff').click()
  await expect(where).toHaveValue('Garage, back wall.')
})

test('a laptop next to the phone shows what the phone did once somebody turns to it', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
  await page.goto(`/homes/${home}`)
  await expect(page.getByLabel('Choose the photos from your walk')).toBeEnabled()
  await page.getByLabel('Which door is it?').fill('The green one ') // the space stays while they are typing
  await saved(page)
  await manager.photo(home, 'hall')
  await manager.call('PATCH', `/api/homes/${home}`, { contactName: 'Dana', was: '' })
  await page.evaluate(() => {
    const now = Date.now
    Date.now = () => now() + 31_000
  })
  await page.getByLabel('Which door is it?').press('End')
  await expect(page.getByText('1 photo so far.')).toBeVisible()
  await expect(page.getByLabel('Who should they call if they get stuck?')).toHaveValue('Dana')
  await expect(page.getByLabel('Which door is it?')).toHaveValue('The green one ')
})

/** Another device changed something, and enough time went by for this page to look again. */
const looksAgain = (page: Page) =>
  page.evaluate(() => {
    const now = Date.now
    Date.now = () => now() + 31_000
  })

test('a refused line stays when another device changes it, and an unfinished number never brings an old one back', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
  await page.goto(`/homes/${home}`)
  const phone = page.getByLabel('Their phone number')
  await expect(phone).toHaveValue('(505) 555-0148')
  await manager.call('PATCH', `/api/homes/${home}`, { contactPhone: '(505) 555-0199', was: '(505) 555-0148' })
  await looksAgain(page)
  await phone.click() // which also makes the page look for news
  await expect(phone).toHaveValue('(505) 555-0199')
  await phone.fill('(505)')
  await expect(page.getByText('Finish the phone number')).toBeVisible()
  await page.waitForTimeout(1200) // longer than it waits before saving
  expect((await manager.read(home)).contactPhone).toBe('(505) 555-0199')
  await phone.fill('(505) 555-0123')
  await saved(page)

  const door = page.getByLabel('Which door is it?')
  await door.fill('The green one. The tag says 48213')
  await expect(page.getByText('This looks like a code')).toBeVisible()
  await expect.poll(async () => (await manager.read(home)).frontText).toBe('The green one.')
  await manager.call('PATCH', `/api/homes/${home}`, { frontText: 'The side door', was: 'The green one.' })
  await looksAgain(page)
  await door.press('End')
  await expect(page.getByText('Somewhere else this was changed to “The side door”.')).toBeVisible()
  await expect(door).toHaveValue('The green one. The tag says 48213')
  await expect(page.locator('.bar [role=status]')).toHaveText('Not saved')
})

test('nothing in a box is dropped by going to another part of the same page', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'gas', label: 'Gas shutoff' }])
  const photoId = await manager.photo(home, 'plan-main')
  for (const name of ['Main floor', 'Basement']) await manager.call('PUT', `/api/homes/${home}/floors/${crypto.randomUUID()}`, { name, photoId, was: null })

  await page.goto(`/homes/${home}?plan=`)
  const name = page.getByLabel('Which floor is this?')
  await name.fill('Upper floor, code 1450')
  await expect(page.getByText('This looks like a code')).toBeVisible()
  await page.getByRole('group', { name: 'Floor', exact: true }).getByRole('button', { name: 'Basement' }).click()
  await expect(name).toBeFocused()
  await expect(name).toHaveValue('Upper floor, code 1450')
  await page.getByRole('group', { name: 'Common names' }).getByRole('button', { name: 'Garage' }).click()
  await expect(name).toHaveValue('Garage')
  await saved(page)

  await openPlace(page, manager, home, 'gas')
  const where = page.getByLabel('Where is it, in one line?')
  await where.fill('Behind the shed 1450, bring a wrench')
  await expect(page.getByText('This looks like a code')).toBeVisible()
  await page.getByLabel('This home has no gas').click()
  await expect(where).toHaveValue('Behind the shed 1450, bring a wrench')
  await expect(where).toBeFocused()
  await where.fill('Behind the shed')
  await saved(page)

  // A name that isn't on the list yet stops them once.
  await page.goto(`/homes/${home}`)
  await page.getByText('Add a place', { exact: true }).click()
  const more = page.getByLabel('Something else')
  await more.fill('Pool pump')
  await page.getByRole('link', { name: 'Check and share' }).click()
  await expect(more).toBeFocused()
  await expect(page.getByText('Press Add to put it on the list.')).toBeVisible()
  await page.getByRole('link', { name: 'Check and share' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Check and share' })).toBeVisible()
})

test.describe('a clash', () => {
  test.use({ expectErrors: true }) // the browser reports the refused save itself

  test('a step that came back with the other version is not put back twice', async ({ signedIn: page, manager }) => {
    const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
    const { id, ...water } = (await manager.read(home)).places[0]!
    const steps = ['Go in', 'Turn left', 'Go downstairs'].map((text) => ({ id: crypto.randomUUID(), text, photoId: null, mark: null }))
    const { rev } = await manager.call<{ rev: number }>('PUT', `/api/homes/${home}/places/${id}`, { ...water, steps })
    await openPlace(page, manager, home)
    await page.waitForLoadState('networkidle') // it has looked for news, and won't again for a while
    const theirs = steps.map((step, i) => (i === 1 ? { ...step, text: 'Turn left at the blue sofa' } : step))
    await manager.call('PUT', `/api/homes/${home}/places/${id}`, { ...water, steps: theirs, rev })
    await page.getByRole('button', { name: 'Remove step 3' }).click()
    await page.getByRole('button', { name: 'Use the other version' }).click()
    await expect(page.getByLabel('Directions for step 3')).toHaveValue('Turn left at the blue sofa')
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0)
  })
})

test('a quick word takes the place of text that was refused', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
  await openPlace(page, manager, home)
  await page.getByRole('button', { name: 'Add a step without a photo' }).click()
  const step = page.getByLabel('Directions for step 2')
  await step.fill('4821')
  await expect(page.getByText('This looks like a code: “4821”.')).toBeVisible()
  await page.getByRole('button', { name: 'Open this door' }).click()
  await expect(step).toHaveValue('Open this door')
  await expect(page.getByText('This looks like a code')).toHaveCount(0)
  await saved(page)
  expect((await manager.read(home)).places[0]!.steps[0]!.text).toBe('Open this door')
})

test.describe('without signal', () => {
  test.use({ expectErrors: true })

  test('nothing is lost: words and photos wait on the phone and go when it can', async ({ signedIn: page, context, manager }) => {
    const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
    await page.goto(`/homes/${home}`)
    await context.setOffline(true)
    await page.getByLabel('Choose the photos from your walk').setInputFiles(walk('front', 'hall'))
    await expect(page.getByText('No signal. 2 photos are safe on this device and will upload when it is back.')).toBeVisible()
    await place(page, 'Water shutoff').click()
    await page.getByLabel('Where is it, in one line?').fill('Behind the furnace')
    await expect(page.locator('.bar [role=status]')).toHaveText('No signal. Kept on this device.')

    // The browser is closed and opened again somewhere with signal.
    await page.close()
    await context.setOffline(false)
    const later = await context.newPage()
    await later.goto(`/homes/${home}`)
    await uploaded(later)
    await saved(later)
    await expect(later.getByText('2 photos so far.')).toBeVisible()
    await expect.poll(async () => (await manager.read(home)).places[0]!.where).toBe('Behind the furnace')
    expect((await manager.read(home)).photos).toHaveLength(2)
  })

  test('photos go on uploading from the list of homes, and signing out warns about them', async ({ signedIn: page, manager }) => {
    const home = await manager.home('Hilltop')
    await page.route('**/api/homes/*/photos/**', (route) => (route.request().method() === 'PUT' ? route.abort() : route.continue()))
    await page.goto(`/homes/${home}`)
    await page.getByLabel('Choose the photos from your walk').setInputFiles(walk('front', 'hall'))
    await expect(page.getByText('No signal. 2 photos are safe on this device and will upload when it is back.')).toBeVisible()
    // Nothing on the map uses them, so they don't hold up the preview.
    await page.getByRole('link', { name: 'All homes' }).click()
    await expect(page.getByText('2 photos still on this device, waiting for signal.')).toBeVisible()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByText('To make sure they are saved, open Hilltop while you have signal.')).toBeVisible()

    await page.unroute('**/api/homes/*/photos/**')
    await signalReturns(page)
    await expect(page.getByText('Hilltop.')).toHaveCount(0)
    expect((await manager.read(home)).photos).toHaveLength(2)
  })

  test('the preview waits for photos that are still on the way', async ({ signedIn: page, manager }) => {
    const home = await manager.home()
    await page.route('**/api/homes/*/photos/**', (route) => (route.request().method() === 'PUT' ? route.abort() : route.continue()))
    await page.goto(`/homes/${home}`)
    await page.getByRole('button', { name: 'Choose its photo' }).click()
    await page.getByRole('dialog').getByLabel('Choose the photos from your walk').setInputFiles(walk('front'))
    await expect(page.getByRole('img', { name: 'The front door' })).toBeVisible()
    await saved(page)
    await page.getByRole('button', { name: 'Preview' }).click()
    await expect(page.getByText('Wait for 1 photo to finish uploading.')).toBeVisible()
    await page.unroute('**/api/homes/*/photos/**')
    await signalReturns(page)
    await uploaded(page)
    await page.getByRole('button', { name: 'Preview' }).click()
    await expect(page).toHaveURL(/\/preview$/)
  })

  test('a photo that did not load says so, and comes back by itself', async ({ signedIn: page, manager }) => {
    const home = await manager.exampleHome()
    await page.route('**/api/homes/*/photos/**', (route) => route.abort())
    await openPlace(page, manager, home)
    await expect(page.getByAltText('No signal').first()).toBeVisible()
    await page.unroute('**/api/homes/*/photos/**')
    await signalReturns(page)
    await expect(page.getByAltText('No signal')).toHaveCount(0)
    await expect.poll(() => page.locator('.steps .markable img').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  })

  test('a photo that is still on another phone is not called missing', async ({ signedIn: page, manager }) => {
    const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
    const { id, ...water } = (await manager.read(home)).places[0]!
    const steps = [{ id: 'a', text: 'Go in', photoId: '00000000-0000-4000-8000-000000000000', mark: null }]
    await manager.call('PUT', `/api/homes/${home}/places/${id}`, { ...water, steps })
    await page.goto(`/homes/${home}?place=${id}`)
    await expect(page.getByRole('button', { name: 'Photo not here yet' })).toBeVisible()
    await expect(page.getByText('If you added this photo on another phone, open this home there while it has signal.')).toBeVisible()
  })

  test('the other version of a place brings its photos with it', async ({ signedIn: page, manager }) => {
    const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
    const id = await openPlace(page, manager, home)
    const { id: _, ...theirs } = (await manager.read(home)).places[0]!
    const steps = [{ id: 'a', text: 'Go in', photoId: await manager.photo(home, 'hall'), mark: null }]
    await manager.call('PUT', `/api/homes/${home}/places/${id}`, { ...theirs, steps, where: 'Theirs' })
    await page.getByLabel('Where is it, in one line?').fill('Mine')
    await page.getByRole('button', { name: 'Use the other version' }).click()
    await expect(page.getByLabel('Where is it, in one line?')).toHaveValue('Theirs')
    await expect.poll(() => page.locator('.steps .markable img').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await expect(page.getByText('Photo not here yet')).toHaveCount(0)
  })

  test('a place changed on two devices waits for a choice', async ({ signedIn: page, manager }) => {
    const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
    const id = await openPlace(page, manager, home)
    const { id: _, ...theirs } = (await manager.read(home)).places[0]!
    await manager.call('PUT', `/api/homes/${home}/places/${id}`, { ...theirs, where: 'Theirs' })

    await page.getByLabel('Where is it, in one line?').fill('Mine')
    await expect(page.getByText('This place was changed somewhere else, so there are two versions.')).toBeVisible()
    await expect(page.getByText('Where it is. Yours: “Mine”. The other: “Theirs”.')).toBeVisible()
    expect((await manager.read(home)).places[0]!.where).toBe('Theirs')

    // Until then nothing says it is saved, wherever the manager goes. Preview leads back to the question.
    await expect(page.locator('.bar [role=status]')).toHaveText('Not saved')
    const question = page.locator('main [role=alert]', { hasText: 'two versions' })
    for (let press = 0; press < 2; press++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      await expect(question).not.toBeInViewport()
      await page.getByRole('button', { name: 'Preview' }).click()
      await expect(question).toBeInViewport({ ratio: 1 })
      await expect(question).toBeFocused()
    }
    await page.goto(`/homes/${home}?share=`)
    await page.getByRole('button', { name: 'Make link' }).click()
    await expect(page.getByText('Some changes are not saved, so a link would not show them.')).toBeVisible()
    expect(withDatabase((db) => db.prepare('SELECT id FROM links WHERE property_id = ?').all(home))).toEqual([])
    await page.locator('.notice').getByRole('link', { name: 'Water shutoff' }).click()
    await page.getByRole('button', { name: 'Keep mine' }).click()
    await expect.poll(async () => (await manager.read(home)).places[0]!.where).toBe('Mine')
  })

  test('so does a line about the home itself', async ({ signedIn: page, manager }) => {
    const home = await manager.home('Test house')
    await page.goto(`/homes/${home}`)
    const door = page.getByLabel('Which door is it?')
    await expect(door).toBeEditable()
    // Typed on the phone, while this page has been open for a while.
    await manager.call('PATCH', `/api/homes/${home}`, { frontText: 'Green side door, left of the garage', was: '' })
    await door.fill('Front door. Ring first.')
    await expect(page.getByText('Front door. Yours: “Front door. Ring first.”. The other: “Green side door, left of the garage”.')).toBeVisible()
    expect((await manager.read(home)).frontText).toBe('Green side door, left of the garage')
    await page.getByRole('button', { name: 'Use the other version' }).click()
    await expect(door).toHaveValue('Green side door, left of the garage')
    await saved(page)
  })
})

test('photos are never added twice, and one that can’t be opened is mentioned', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
  await page.goto(`/homes/${home}`)
  const photos = walk('front', 'hall', 'stairs')
  await page.getByLabel('Choose the photos from your walk').setInputFiles(photos.slice(0, 2))
  await expect(page.getByText('2 photos so far.')).toBeVisible()
  await page.getByLabel('Add photos').setInputFiles(photos)
  await expect(page.getByText('3 photos so far.')).toBeVisible()
  await expect(page.getByText('2 photos were here already. The other one was added.')).toBeVisible()

  await page.getByLabel('Add photos').setInputFiles({ name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') })
  const news = page.getByText('A PDF is not a photo. Take a screenshot of it and add that.')
  await expect(news).toBeVisible()
  await place(page, 'Water shutoff').click() // moving on doesn't hide it
  await expect(news).toBeVisible()
  await page.getByRole('button', { name: 'OK' }).click()
  await expect(news).toHaveCount(0)
  await uploaded(page)
  expect((await manager.read(home)).photos).toHaveLength(3)
})

test('says how many photos were not ready when the page was closed', async ({ signedIn: page, context, manager }) => {
  const home = await manager.home()
  await page.goto(`/homes/${home}`)
  const names = Array.from({ length: 30 }, () => 'front')
  await page.getByLabel('Choose the photos from your walk').setInputFiles(walk(...names))
  await expect(page.getByText(/^Getting photo [2-9] of 30 ready. You can carry on, but keep this page open.$/)).toBeVisible()
  await page.close()

  const later = await context.newPage()
  await later.goto(`/homes/${home}`)
  const news = later.getByText(/^\d+ photos were not added, because the page was closed too soon/)
  const missing = Number.parseInt(await news.innerText())
  await later.getByLabel('Add photos').setInputFiles(walk(...names))
  await expect(later.getByText('30 photos so far.')).toBeVisible({ timeout: 15_000 })
  await expect(later.getByText(new RegExp(`^${30 - missing} photos? (?:was|were) here already. The others were added.`))).toBeVisible()
})

test.describe('while a picture is being made ready, which takes a slow phone seconds,', () => {
  /** Opening a picture waits for the returned function, which answers when both sizes of it are drawn. */
  async function slowDown(page: Page): Promise<() => Promise<void>> {
    await page.evaluate(() => {
      const open = window.createImageBitmap as (...picture: unknown[]) => Promise<ImageBitmap>
      window.createImageBitmap = async (...picture: unknown[]) => {
        await new Promise((resolve) => window.addEventListener('go on', resolve, { once: true }))
        return open(...picture)
      }
    })
    return () =>
      page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            const draw = HTMLCanvasElement.prototype.toBlob
            let left = 2
            HTMLCanvasElement.prototype.toBlob = function (done, ...how) {
              draw.call(this, (blob) => {
                done(blob)
                if (--left === 0) setTimeout(resolve)
              }, ...how)
            }
            window.dispatchEvent(new Event('go on'))
          })
      )
  }

  test('words that arrive from another device stay', async ({ signedIn: page, manager }) => {
    const home = await manager.exampleHome()
    const id = await openPlace(page, manager, home)
    const ready = await slowDown(page)
    await page.getByRole('button', { name: 'Circle a spot on photo 2' }).click()
    await page.getByRole('button', { name: 'Use another photo' }).first().click()
    await page.getByRole('dialog').getByLabel('Add photos').setInputFiles(walk('valve'))
    await expect(page.getByRole('dialog').getByText('Getting photo 1 of 1 ready')).toBeVisible()

    const { id: _, ...water } = (await manager.read(home)).places.find((known) => known.id === id)!
    const [first, second, ...others] = water.steps
    const typed = { ...second!, text: 'Typed on a laptop' }
    await manager.call('PUT', `/api/homes/${home}/places/${id}`, { ...water, steps: [first, typed, ...others] })
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))) // as when the camera closes
    await expect(page.getByLabel('Directions for step 3')).toHaveValue('Typed on a laptop')

    await ready()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await saved(page)
    const steps = (await manager.read(home)).places.find((known) => known.id === id)!.steps
    expect(steps[0]).toMatchObject({ id: first!.id, text: first!.text, mark: null })
    expect(steps[0]!.photoId).not.toBe(first!.photoId)
    expect(steps.slice(1)).toEqual([typed, ...others])
  })

  test('closing the list chooses nothing, and what is typed next stays', async ({ signedIn: page, manager }) => {
    const home = await manager.exampleHome()
    const id = await openPlace(page, manager, home)
    const read = async () => (await manager.read(home)).places.find((known) => known.id === id)!.steps
    const before = await read()
    const ready = await slowDown(page)
    await page.getByRole('button', { name: 'Circle a spot on photo 2' }).click()
    await page.getByRole('button', { name: 'Use another photo' }).first().click()
    await page.getByRole('dialog').getByLabel('Add photos').setInputFiles(walk('valve'))
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
    await page.getByLabel('Directions for step 3').fill('Typed since')
    await ready()
    await expect(page.getByText(/^Getting photo/)).toHaveCount(0)
    await uploaded(page)
    await saved(page)
    await expect(page.getByLabel('Directions for step 3')).toHaveValue('Typed since')
    expect(await read()).toEqual(before.map((step, i) => (i === 1 ? { ...step, text: 'Typed since' } : step)))
  })

  test('a plan keeps its new name, and is not turned under a new pin', async ({ signedIn: page, manager }) => {
    const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
    const photoId = await manager.photo(home, 'plan-main')
    await manager.call('PUT', `/api/homes/${home}/floors/${crypto.randomUUID()}`, { name: 'Main floor', photoId, was: null })
    await page.goto(`/homes/${home}?plan=`)
    const ready = await slowDown(page)
    await page.getByRole('button', { name: 'Turn it sideways' }).click()
    await page.getByLabel('Which floor is this?').fill('Cellar')
    await tapSpot(page.getByRole('button', { name: /^Map of Cellar/ }), 0.25, 0.75)
    await expect(page.getByText('Water shutoff is on the map.')).toBeVisible()
    await ready()
    await uploaded(page)
    await saved(page)
    const now = await manager.read(home)
    expect(now.floors).toMatchObject([{ name: 'Cellar', photoId }])
    expect(now.places[0]!.pin!.y).toBeCloseTo(0.75, 1)
  })
})

test('a new home starts with a picture of the outside from above, and a pin on it', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'gas', label: 'Gas shutoff' }])
  await page.goto(`/homes/${home}`)
  await page.getByRole('link', { name: 'Make the map' }).click()
  await page.getByRole('button', { name: 'Add the outside' }).click()
  await page.getByRole('dialog').getByLabel('Choose the picture').setInputFiles(walk('plan-outside'))
  await tapSpot(page.getByRole('button', { name: /^Map of Outside/ }), 0.75, 0.37)
  await expect(page.getByText('Gas shutoff is on the map.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add the outside' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add a floor' })).toBeVisible()
  await uploaded(page)
  await saved(page)

  await page.goto((await manager.link(home)).url!)
  await page.locator('.map .pin.gas').click()
  await expect(page.locator('#gas-plan')).toContainText('On the map: Outside')
})

test('a floor plan takes a pin, by finger or by keyboard', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }, { kind: 'gas', label: 'Gas shutoff' }])
  await manager.photo(home, 'plan-main')
  await page.goto(`/homes/${home}`)
  await page.getByRole('link', { name: 'Make the map' }).click()
  await page.getByRole('button', { name: 'Add a floor' }).click()
  await page.getByRole('button', { name: /^Photo 1 of 1/ }).click()
  const plan = page.getByRole('button', { name: /^Map of Main floor/ })
  const isUpright = () => plan.locator('img').evaluate((image) => (image as HTMLImageElement).naturalHeight > (image as HTMLImageElement).naturalWidth)
  const before = await isUpright()
  for (const upright of [!before, before]) {
    // The second time, the picture is still only on this device.
    await page.getByRole('button', { name: 'Turn it sideways' }).click()
    await expect.poll(isUpright).toBe(upright)
  }
  await tapSpot(plan, 0.25, 0.75)
  await expect(page.getByText('Water shutoff is on the map.')).toBeVisible()
  await page.getByRole('button', { name: 'Next: Gas shutoff' }).click()
  await plan.focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('Gas shutoff is on the map.')).toBeVisible()
  await saved(page)
  // Choosing one from the list: black, and not washed out by the finger that is still on it.
  const chip = page.getByRole('group', { name: 'Which place to pin' }).getByRole('button', { name: /^Water shutoff/ })
  await chip.click()
  await expect(chip).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  await page.getByRole('button', { name: /^Gas shutoff/ }).click()

  const pins = (await manager.read(home)).places.map(({ pin }) => pin!)
  expect(pins[0]!.x).toBeCloseTo(0.25, 1)
  expect(pins[0]!.y).toBeCloseTo(0.75, 1)
  expect(pins[1]).toMatchObject({ x: 0.52, y: 0.5 })

  // Another floor, straight from the camera. One tap on it must not take a pin off the first.
  await page.getByRole('button', { name: 'Add another floor' }).click()
  await page.getByRole('dialog').getByLabel('Choose the picture').setInputFiles(walk('plan-lower'))
  await expect(page.getByRole('button', { name: /^Map of Basement/ })).toBeVisible()
  await expect(page.getByText('Gas shutoff has its pin on Main floor.')).toBeVisible()
  await uploaded(page)

  // Without gas in this home nobody sees that pin, so it doesn't keep the plan from being turned.
  await openPlace(page, manager, home, 'gas')
  await page.getByLabel('This home has no gas').check()
  await saved(page)
  await page.goto(`/homes/${home}?plan=`)
  await expect(page.getByText('To turn the picture, remove its pins first.')).toBeAttached()
  await page.getByRole('button', { name: 'Remove pin' }).click()
  await expect(page.getByRole('button', { name: 'Turn it sideways' })).toBeVisible()
  await page.getByRole('link', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Test house' })).toBeFocused()
})

test('links are made, seen and turned off in one place', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  await page.goto(`/homes/${home}?share=`)
  await page.getByLabel('1 year').check()
  await page.getByLabel('Show where the alarm is').check()
  await expect(page.getByLabel('30 days')).toBeChecked() // the longest a link with the alarm can work
  await page.getByLabel('Who is it for?').fill('Alarm company')
  await page.getByRole('button', { name: 'Make link' }).click()
  const url = await page.locator('.ready a.url').innerText()
  expect((await page.request.get(url)).status()).toBe(200)
  const ready = page.getByRole('region', { name: 'Link ready' })
  await expect(ready).toContainText('The address.')
  await expect(ready).not.toContainText('The alarm, by phone')

  await expect(page.locator('.links')).toContainText('Shows where the alarm is.')
  await page.getByRole('button', { name: 'Turn this link off' }).click()
  await expect(page.getByText('It stops working within minutes on any phone that has signal.')).toBeVisible()
  await page.getByRole('button', { name: 'Turn it off' }).click()
  await expect(page.getByText('Links that have ended (1)')).toBeVisible()
  expect((await page.request.get(url)).status()).toBe(410)

  // Nobody should walk into an alarm that the link says nothing about.
  await page.getByRole('button', { name: 'Make link' }).click()
  await expect(ready).toContainText('The alarm, by phone, if it will be on when they arrive.')
})

test('a step can get another photo', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  const id = await openPlace(page, manager, home)
  const steps = async () => (await manager.read(home)).places.find((place) => place.id === id)!.steps
  const before = await steps()
  await page.getByRole('button', { name: 'Circle a spot on photo 2' }).click()
  await page.getByRole('button', { name: 'Use another photo' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: /^Photo 1 of/ }).click()
  await saved(page)
  const [first, ...others] = await steps()
  // Its words stay. The circle was around something on the other photo.
  expect(first).toMatchObject({ id: before[0]!.id, text: before[0]!.text, mark: null })
  expect(first!.photoId).not.toBe(before[0]!.photoId)
  expect(others).toEqual(before.slice(1))
})

test('says how much still fits before it cuts anything off', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  await openPlace(page, manager, home)
  const line = page.getByLabel('Where is it, in one line?')
  await line.fill('x'.repeat(110))
  await expect(page.getByText('10 letters left.')).toBeVisible()
  await line.press('End')
  await page.keyboard.type('Bring a wrench')
  await expect(page.getByText('That is as long as it can be. Anything after it was left out.')).toBeVisible()
  await expect(line).toHaveValue(`${'x'.repeat(110)}Bring a wr`)
})

test('photos added to a finished route go in before the place itself', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  await openPlace(page, manager, home)
  const last = page.locator('.steps textarea').last()
  const [arrival, count] = [await last.inputValue(), await page.locator('.steps textarea').count()]
  await page.getByRole('button', { name: 'Add more photos' }).click()
  const tray = page.getByRole('dialog')
  await expect(tray.getByText('These go in just before the last photo, the one of the water shutoff.')).toBeVisible()
  await tray.getByRole('button', { name: /^Photo 1 of/ }).click()
  await tray.getByRole('button', { name: 'Use 1 photo' }).click()
  await expect(page.locator('.steps textarea')).toHaveCount(count + 1)
  await expect(last).toHaveValue(arrival)
  await expect(page.locator('.steps > li').nth(count)).toBeFocused() // the new one, after the front door and the others
})

test('the list of photos opens at the top, where every route begins', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  // Everything but the last photos is in use, and there is a new place to make a route for.
  for (const picture of ['front', 'hall']) await manager.photo(home, picture)
  await page.goto(`/homes/${home}`)
  await page.getByText('Add a place').click()
  await page.getByLabel('Something else').fill('Sump pump')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await place(page, 'Sump pump').click()
  await expect(page.getByText('Quicker than typing')).toHaveCount(0) // said once, on an empty map
  await page.getByRole('button', { name: 'Choose photos' }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: /^Photo 1 of/ })).toBeInViewport()
})

test('photos without a date stay in the order they were chosen', async ({ signedIn: page, manager }) => {
  const home = await manager.home()
  await page.goto(`/homes/${home}`)
  const names = ['front', 'hall', 'stairs', 'utility', 'valve', 'lower-hall']
  // The first ones take longest to arrive.
  let late = names.length
  await page.route('**/api/homes/*/photos/**', async (route) => {
    if (route.request().method() === 'PUT') await new Promise((done) => setTimeout(done, 150 * late--))
    await route.continue()
  })
  const files = names.map((name) => ({ name: `${name}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(examplePhoto(name)) }))
  await page.getByLabel('Choose the photos from your walk').setInputFiles(files)
  await expect(page.getByText('6 photos so far.')).toBeVisible()
  await uploaded(page)
  const order = async () => {
    await page.getByRole('button', { name: 'See or delete them' }).click()
    return page.locator('.photos li').evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.photo))
  }
  const chosen = await order()
  await page.reload()
  expect(await order()).toEqual(chosen)
})

test('steps can be moved, taken out and put back', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  await openPlace(page, manager, home)
  const words = () => page.locator('.steps textarea').evaluateAll((boxes) => boxes.map((box) => (box as HTMLTextAreaElement).value))
  const before = await words()
  // The button moves with its step, and stays under the finger.
  const up = page.getByRole('button', { name: 'Move step 4 up' })
  await up.scrollIntoViewIfNeeded()
  const at = (await up.boundingBox())!
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
  expect(await words()).toEqual([before[2], before[0], before[1], ...before.slice(3)])
  for (const n of [2, 3]) await page.getByRole('button', { name: `Move step ${n} down` }).click()
  expect(await words()).toEqual(before)

  await page.getByRole('button', { name: 'Move step 3 up' }).click()
  expect(await words()).toEqual([before[1], before[0], ...before.slice(2)])
  const quickly = 500
  await page.getByRole('button', { name: 'Remove step 2' }).click()
  expect(await words()).toEqual([before[0], ...before.slice(2)])
  await page.waitForTimeout(quickly)
  // Another one after it. Undo brings back both.
  await page.getByRole('button', { name: 'Remove step 2' }).click()
  await expect(page.getByText('2 steps removed.')).toBeVisible()
  await page.waitForTimeout(quickly)
  await page.getByRole('button', { name: 'Undo' }).click()
  await saved(page)
  await page.reload()
  expect(await words()).toEqual([before[1], before[0], ...before.slice(2)])
})

test('a double tap takes out one step and touches nothing else', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  const id = await openPlace(page, manager, home)
  const steps = async () => (await manager.read(home)).places.find((known) => known.id === id)!.steps
  const before = await steps()
  // What moves up under the finger is the photo of the place itself for one, and the buttons of another step for the other.
  for (const n of [before.length, before.length - 1]) {
    const remove = page.getByRole('button', { name: `Remove step ${n}`, exact: true })
    await remove.scrollIntoViewIfNeeded()
    const at = (await remove.boundingBox())!
    for (let tap = 0; tap < 2; tap++) await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2)
    await expect(page.getByText('Step removed.')).toBeVisible()
    await saved(page)
    expect(await steps()).toEqual(before.filter((_, i) => i !== n - 2))
    await page.waitForTimeout(500)
    await page.getByRole('button', { name: 'Undo' }).click()
    await saved(page)
    expect(await steps()).toEqual(before)
  }
})

test('the list of photos to delete offers only that', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  await manager.photo(home, 'front')
  await page.goto(`/homes/${home}`)
  await page.getByRole('button', { name: 'See or delete them' }).click()
  const tray = page.getByRole('dialog')
  await expect(tray.getByLabel('Add photos')).toHaveCount(0)
  const total = (await manager.read(home)).photos.length
  await tray.getByRole('button', { name: /^Photo \d+ of/, disabled: false }).click() // the only one that no place uses
  await tray.getByRole('button', { name: 'Delete 1 photo' }).click()
  await expect(page.getByText(`${total - 1} photos so far.`)).toBeVisible()
  expect((await manager.read(home)).photos).toHaveLength(total - 1)
})

test('the preview says whether the alarm is on it', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  await page.goto(`/homes/${home}/preview`)
  await expect(page.getByText('The alarm is left out, as on most links.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Security alarm keypad' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Show it' }).click()
  await expect(page.getByText('This is a link that includes the alarm.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Security alarm keypad' })).toBeVisible()
})

test('a home can be deleted, after saying what that takes with it', async ({ signedIn: page, manager }) => {
  const home = await manager.home('House to delete')
  await page.goto(`/homes/${home}`)
  await page.getByRole('button', { name: 'Delete this home' }).dblclick() // a double tap only asks
  await expect(page.getByText('Delete House to delete, its photos and its links?')).toBeVisible()
  await page.getByRole('button', { name: 'Keep it' }).click()
  await expect(page.getByRole('button', { name: 'Delete this home' })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Delete everything' }).click()
  await expect(page).toHaveURL(/\/homes$/)
  await expect(page.getByRole('link', { name: 'House to delete' })).toHaveCount(0)
})

test('an alarm somebody names themselves stays off links too', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house')
  await page.goto(`/homes/${home}`)
  await page.getByText('Add a place').click()
  await page.getByLabel('Something else').fill('Alarm panel')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await place(page, 'Alarm panel').click()
  await expect(page.getByText('This place stays off every link unless you choose to include it.')).toBeVisible()
  await page.getByLabel('Where is it, in one line?').fill('Coat closet')
  await saved(page)
  const { url } = await manager.link(home)
  expect(await (await page.request.get(url!)).text()).not.toContain('Coat closet')

  // Or when it gets that name later.
  const other = await manager.home('Other house', [{ kind: 'other', label: 'Closet' }])
  await openPlace(page, manager, other, 'other')
  await page.getByText('Rename, change or delete this place').click()
  await page.getByLabel('Name on the map').fill('Alarm box')
  await page.getByRole('button', { name: 'Keep it off links' }).click()
  await expect(page.getByText('This place stays off every link unless you choose to include it.')).toBeVisible()
  await saved(page)
  expect((await manager.read(other)).places[0]!.kind).toBe('alarm')
})

test('something that only sounds like the alarm is not left off links without a word', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  await page.goto(`/homes/${home}`)
  await page.getByText('Add a place').click()
  await page.getByLabel('Something else').fill('Gate keypad')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(place(page, 'Gate keypad')).toContainText('Stays off links')
  await place(page, 'Gate keypad').click()
  const address = page.url()
  await page.getByLabel('Where is it, in one line?').fill('On the post, left of the drive')
  await saved(page)
  await page.goto(`/homes/${home}?share=`)
  await expect(page.getByText('Not on this link: Security alarm keypad, Gate keypad.')).toBeVisible()
  await page.getByLabel('Show where the alarm is').check()
  await expect(page.getByText('On this link: Security alarm keypad, Gate keypad.')).toBeVisible()

  // The way to show it without showing the alarm.
  await page.goto(address)
  await page.getByRole('button', { name: 'Show it on every link' }).click()
  await saved(page)
  const { url } = await manager.link(home)
  const shown = await (await page.request.get(url!)).text()
  expect(shown).toContain('On the post, left of the drive')
  expect(shown).not.toContain('Security alarm keypad')
})

test('a second gas shutoff comes with its warnings', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'gas', label: 'Gas shutoff' }])
  await page.goto(`/homes/${home}`)
  await page.getByText('Add a place').click()
  await page.getByLabel('Something else').fill('Gas shutoff, guest house')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await place(page, 'Gas shutoff, guest house').click()
  await page.getByLabel('Where is it, in one line?').fill('Behind the guest house')
  await saved(page)
  await page.goto((await manager.link(home)).url!)
  await page.locator('#home').getByRole('link', { name: 'Gas shutoff, guest house' }).click()
  await expect(page.locator('.route:target .safety')).toContainText('If you smell gas or hear hissing, leave now.')
})

test('a form keeps what it can’t send, and says why', async ({ signedIn: page }) => {
  await page.goto('/homes/new')
  await page.getByLabel('Name', { exact: true }).fill('House with half a number')
  const phone = page.getByLabel('Their phone number')
  await phone.fill('505 55')
  await expect(page.getByText('Finish the phone number, or leave it empty. It is not saved yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Add home' }).click()
  await expect(phone).toBeFocused()
  await expect(page).toHaveURL(/\/homes\/new$/)
  await phone.fill('505 555 0148')
  await page.getByRole('button', { name: 'Add home' }).click()
  await expect(page.getByLabel('Their phone number')).toHaveValue('505 555 0148')
  await expect(page.getByRole('heading', { level: 1, name: 'House with half a number' })).toBeVisible()
})
