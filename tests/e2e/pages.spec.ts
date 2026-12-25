import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './support'

/** Every screen, at phone and desktop size: nothing sticks out, and it works for people who don't use it by eye or by finger. */
async function check(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const { width, content, over } = await page.evaluate(() => {
    const width = document.documentElement.clientWidth
    return {
      width,
      content: document.documentElement.scrollWidth,
      over: [...document.body.querySelectorAll<HTMLElement>('*')]
        .filter((element) => element.getBoundingClientRect().right > width + 1 && element.checkVisibility() && !element.closest('.unseen, svg, .symbols'))
        .map((element) => element.outerHTML.slice(0, 120)),
    }
  })
  expect(content, over.join('\n')).toBeLessThanOrEqual(width)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html).join(' | ')}`)).toEqual([])
}

for (const path of ['/', '/sign-in', '/s/demo', '/s/demo#water', '/s/demo#gas', '/s/demo#place-1']) {
  test(path, async ({ page }) => {
    await page.goto(path)
    await check(page)
  })
}

test('the front page says where to begin', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Map your home' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
})

test.describe('a page that is not there', () => {
  test.use({ expectErrors: true }) // browsers report the 404 itself

  test('says so', async ({ page }) => {
    for (const path of ['/no-such-page', '/s/0123456789abcdef0123456789abcdef']) {
      await page.goto(path)
      await check(page)
    }
  })
})

test('homes', async ({ signedIn: page }) => {
  for (const path of ['/homes', '/homes/new']) {
    await page.goto(path)
    await check(page)
  }
})

test('a finished home', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  await manager.link(home, { label: 'Sam, plumber' })
  const { places } = await manager.read(home)
  const views = ['', `?place=${places[0]!.id}`, `?place=${places.find(({ kind }) => kind === 'alarm')!.id}`, '?plan=', '?share=', '/preview']
  for (const view of views) {
    await page.goto(`/homes/${home}${view}`)
    await check(page)
  }
})

test('an empty home', async ({ signedIn: page, manager }) => {
  const home = await manager.home('Test house', [{ kind: 'gas', label: 'Gas shutoff' }])
  const { places } = await manager.read(home)
  for (const view of ['', `?place=${places[0]!.id}`, '?plan=', '?share=']) {
    await page.goto(`/homes/${home}${view}`)
    await check(page)
  }
})

test('the photo tray', async ({ signedIn: page, manager }) => {
  const home = await manager.exampleHome()
  const { places } = await manager.read(home)
  await page.goto(`/homes/${home}?place=${places[0]!.id}`)
  await page.getByRole('button', { name: 'Add more photos' }).click()
  await page.getByRole('button', { name: /^Photo 3 of/ }).click()
  await check(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
