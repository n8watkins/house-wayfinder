# House Wayfinder

A map of a home for someone who has never been in it.

A manager walks the house once with a phone, taking a photo at every door and turn.
Whoever needs the water shutoff opens a link, taps **Water shutoff**, and follows those photos from the front door until they are standing in front of it.

![Three phone screens. The first lists the water, gas and electrical shutoffs as large signs. The second shows the way to the water shutoff: a photo of a hall with a circle around the door to take, and a sentence above it. The third is the manager's page, where the same photos and sentences are put in order.](docs/images/screens.jpg)

## What the person at the house gets

- A link. No account, no app.
- The water, gas and electrical shutoffs first, in large type.
- One photo and one sentence per turn, with a circle around the thing to look for, then what to do there and who to call if they are stuck.
- The same page with no signal, once it has opened. It says so when everything is saved on the phone.

## What the manager does

- Takes or adds photos, taps them in walking order, and says what to do at each one.
- Adds a pin on a floor plan or a sketch, if there is one.
- Makes a link for one person, for a day, a week, a month or a year, and turns it off whenever they like.

Everything saves by itself, and waits for signal when there is none.

## What it never keeps

- **Alarm, door, gate, lockbox and Wi-Fi codes.** Text that looks like one is refused in the box it was typed in and never sent.
  It can't catch everything, so the page also asks you not to write them.
- **Where a photo was taken.** Location and camera details are removed from every photo before it is stored.
- **The alarm's location**, on any link, unless you tick it for that link.

A copy saved on someone's phone can't be erased from afar while that phone has no signal.
It ends by itself with the link, and after 30 days at most (7 days if it shows the alarm).

The example home, Juniper House, does not exist. Its photos are pictures of a 3D model made for this project.

## Run it on your computer

You need Node 22 or newer.

```bash
npm ci
cp .dev.vars.example .dev.vars   # then fill in the two secrets
npm run preview                  # http://localhost:3140
```

Sign in as `manager@example.com`. Codes aren't emailed here: `npm run code` prints the newest one.
**Add the example home** on the first screen gives you a finished map to look around in.

`npm run dev` is quicker for changing screens, but saving pages for offline use, security headers and size limits only work in `npm run preview`.

## Test it

```bash
npm run lint
npm run type-check
npm run test:unit
npx playwright install chromium  # once
npm run test:e2e                 # the real build, on phone and desktop sizes
```

## Find your way around

| Where | What |
|---|---|
| `app/`, `components/` | the manager's pages (Next.js) |
| `lib/share/`, `public/s/sw.js` | the page behind a link, and its offline copy: plain HTML, one small script |
| `lib/guard.ts` | what counts as a code |
| `lib/server/`, `migrations/` | accounts, homes, photos and links (D1 and R2) |
| `worker/index.ts` | the Cloudflare Worker around it all: size limits and security headers |
| `demo/` | the example home |

To put it online, see [docs/DEPLOY.md](docs/DEPLOY.md).
