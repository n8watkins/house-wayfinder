# Working on House Wayfinder

The one job: a maintenance person opens a link on their phone, picks "Water shutoff", and is standing in front of it within two minutes without calling anyone. Judge every change by that.

## Rules that must not break

- Never store alarm, door, gate, lockbox or Wi-Fi codes, and keep telling the manager so. Every text a manager types goes through `lib/guard.ts` twice: in the box (`components/Field.tsx`) and on the server (`lib/server/input.ts`).
- A link without the alarm shows no trace of one: not in the text, photos, pins, page source or saved copy (`lib/share/view.ts`).
- Who someone is comes only from their session, never from the request. Every query for a home also asks whose it is (`lib/server/homes.ts`).
- The page behind a link stays plain HTML with one small script. The words must be there before any photo, on one bar of signal and without JavaScript. Never say "saved" before reading the copy back.
- Nothing a manager typed is ever lost or replaced without a word. After anything that waits (a photo, the server), work a change out from the home as it is now: `store.changePlace(id, (now) => …)`. What two devices changed is put together in `lib/versions.ts`. After touching how things are saved, run `RUNS=1000 npx vitest run two-devices`: two devices do things at random on bad lines, and nothing may go missing.
- Never rename `public/s/sw.js`: phones that saved a page look for it by that name.
- This repository is public. No real addresses, names or phone numbers in examples or tests (phone numbers: 555-01xx), no secrets, no Cloudflare account id.
- Left out on purpose for now: billing, teams, 3D, integrations.

## Habits

- Plain words in the interface, and the same word for the same thing everywhere: home, place, link, map, floor plan.
- Commit messages are Conventional Commits. `feat` and `fix` are for what a user would notice, in their words.
- `npm run preview` runs the real Worker on port 3140. Offline use, security headers and size limits don't exist in `npm run dev`.
- `npm run test:e2e` builds and serves its own copy on 127.0.0.2:3141. Set `E2E_SKIP_BUILD=1` to reuse the last build, and `E2E_CHROMIUM` to use a browser that is already installed.
- After changing `wrangler.jsonc`, run `npm run cf-typegen`.
