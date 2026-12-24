import type { Locator, Page } from '@playwright/test'
import { CAMERA, examplePhoto, withCameraDetails } from '../support/photos'
import { expect, expectPhotosDrawn, managerEmail, newestCode, test, withDatabase, type Manager } from './support'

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
const uploaded = (page: Page) => expect(page.getByText(/^Uploading photos/)).toHaveCount(0)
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

test('maps a home from one walk, and the link leads there', async ({ page, context, browser }) => {
  // Sign in with a code.
  const email = managerEmail(55)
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
  await tray.getByRole('button', { name: 'Use 5 photos' }).click()
  await page.getByRole('group', { name: 'Quick words for step 2' }).getByRole('button', { name: 'Go straight on' }).click()
  await expect(page.getByLabel('Directions for step 2')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Directions for step 3')).toBeFocused()
  await page.keyboard.type('Down the stairs')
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

  // Someone else opens it, on a phone that has never been here.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const theirs = await phone.newPage()
  await theirs.goto(url)
  await theirs.getByRole('link', { name: /Water shutoff/ }).click()
  await expect(theirs.locator('#water .do')).toHaveText([
    '1Start at the front door, the green one.', '2Go straight on', '3Down the stairs',
    '4Go to the spot in this photo.', '5Go to the spot in this photo.', '6The red lever.',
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
  await saved(page)
  expect(sent.join()).not.toContain('4821')
  expect(stored()).toBe('Beeps for 30 seconds.')

  await notes.fill('Beeps for 30 seconds. Ask Dana for the code.')
  await expect(page.getByText('This looks like a code')).toHaveCount(0)
  await expect.poll(stored).toBe('Beeps for 30 seconds. Ask Dana for the code.')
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

  test('a place changed on two devices waits for a choice', async ({ signedIn: page, manager }) => {
    const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }])
    const id = await openPlace(page, manager, home)
    const { id: _, ...theirs } = (await manager.read(home)).places[0]!
    await manager.call('PUT', `/api/homes/${home}/places/${id}`, { ...theirs, where: 'Theirs' })

    await page.getByLabel('Where is it, in one line?').fill('Mine')
    await expect(page.getByText('This place was changed somewhere else, so there are two versions.')).toBeVisible()
    expect((await manager.read(home)).places[0]!.where).toBe('Theirs')
    await page.getByRole('button', { name: 'Keep mine' }).click()
    await expect.poll(async () => (await manager.read(home)).places[0]!.where).toBe('Mine')
  })
})

test('a floor plan takes a pin, by finger or by keyboard', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'water', label: 'Water shutoff' }, { kind: 'gas', label: 'Gas shutoff' }])
  await manager.photo(home, 'plan-main')
  await page.goto(`/homes/${home}`)
  await page.getByRole('link', { name: 'Add a floor plan' }).click()
  await page.getByRole('button', { name: 'Add a floor' }).click()
  await page.getByRole('button', { name: /^Photo 1 of 1/ }).click()
  const plan = page.getByRole('button', { name: /^Plan of Main floor/ })
  await tapSpot(plan, 0.25, 0.75)
  await expect(page.getByText('Water shutoff is on the plan.')).toBeVisible()
  await page.getByRole('button', { name: 'Next: Gas shutoff' }).click()
  await plan.focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('Gas shutoff is on the plan.')).toBeVisible()
  await saved(page)

  const pins = (await manager.read(home)).places.map(({ pin }) => pin!)
  expect(pins[0]!.x).toBeCloseTo(0.25, 1)
  expect(pins[0]!.y).toBeCloseTo(0.75, 1)
  expect(pins[1]).toMatchObject({ x: 0.52, y: 0.5 })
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

  await expect(page.locator('.links')).toContainText('Shows where the alarm is.')
  await page.getByRole('button', { name: 'Turn this link off' }).click()
  await expect(page.getByText('It stops working at once on any phone that has signal.')).toBeVisible()
  await page.getByRole('button', { name: 'Turn it off' }).click()
  await expect(page.getByText('Links that have ended (1)')).toBeVisible()
  expect((await page.request.get(url)).status()).toBe(410)
})

test('steps can be moved, taken out and put back', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  await openPlace(page, manager, home)
  const words = () => page.locator('.steps textarea').evaluateAll((boxes) => boxes.map((box) => (box as HTMLTextAreaElement).value))
  const before = await words()
  await page.getByRole('button', { name: 'Move step 3 up' }).click()
  expect(await words()).toEqual([before[1], before[0], ...before.slice(2)])
  await page.getByRole('button', { name: 'Remove step 2' }).click()
  expect(await words()).toEqual([before[0], ...before.slice(2)])
  await page.getByRole('button', { name: 'Undo' }).click()
  await saved(page)
  await page.reload()
  expect(await words()).toEqual([before[1], before[0], ...before.slice(2)])
})

test('a home can be deleted, after saying what that takes with it', async ({ signedIn: page, manager }) => {
  const home = await manager.home('House to delete')
  await page.goto(`/homes/${home}`)
  await page.getByRole('button', { name: 'Delete this home' }).click()
  await expect(page.getByText('Delete House to delete, its photos and its links?')).toBeVisible()
  await page.getByRole('button', { name: 'Delete everything' }).click()
  await expect(page).toHaveURL(/\/homes$/)
  await expect(page.getByRole('link', { name: 'House to delete' })).toHaveCount(0)
})
