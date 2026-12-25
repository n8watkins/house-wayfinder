# Deploying

House Wayfinder is one Cloudflare Worker (`wrangler.jsonc`): the Next.js app built by OpenNext, a D1 database, a private R2 bucket for photos, and Cloudflare Email Service for sign-in codes.

You need the Workers Paid plan (Email Service sends to any address only on that plan) and a domain on Cloudflare.
To use another address than `house-wayfinder.n8builds.dev`, change it in all four places in `wrangler.jsonc`: `routes`, `PUBLIC_URL`, `EMAIL_FROM` and `allowed_sender_addresses`.

## The first time

Log in. If your login reaches more than one account, also set `CLOUDFLARE_ACCOUNT_ID` in your terminal; it isn't in this repository, because the repository is public.

```bash
npx wrangler login
```

Make the database and the photo bucket. Both are found by name, so nothing needs to be copied into `wrangler.jsonc`.

```bash
npx wrangler d1 create house-wayfinder --update-config=false
npx wrangler r2 bucket create house-wayfinder-photos --update-config=false
npm run db:migrate
```

Let the domain send email. Skip this if `npx wrangler email sending list` already shows it.

```bash
npx wrangler email sending enable n8builds.dev
```

A new Worker needs its secrets with the first deploy.
Write them to a file **outside this folder**, for example `~/house-wayfinder.secrets`, with your own address in the last line:

```bash
node -e "const r=()=>require('crypto').randomBytes(32).toString('base64url');console.log('BETTER_AUTH_SECRET='+r()+'\nLINK_SECRET='+r()+'\nMANAGER_EMAILS=you@example.com')" > ~/house-wayfinder.secrets
```

Then build, deploy, and delete the file:

```bash
npm run build:worker && npx wrangler deploy --secrets-file ~/house-wayfinder.secrets && rm ~/house-wayfinder.secrets
```

Check it, with a phone at hand:

1. `https://house-wayfinder.n8builds.dev/healthz` answers `ok`.
2. Sign in: the code arrives by email.
3. Add the example home, make a link, and scan its code with the phone.
4. Wait for "Saved on this phone", turn on airplane mode, open the link again and follow the water shutoff to the end.

## After that

```bash
npm run db:migrate && npm run deploy
```

Nothing deploys by itself: GitHub only runs the checks (`.github/workflows/ci.yml`).

## The secrets

| Secret | What it does | If you change it |
|---|---|---|
| `MANAGER_EMAILS` | who may sign in: addresses separated by commas | whoever is taken off is out at once; their homes and links stay |
| `BETTER_AUTH_SECRET` | protects sign-in | everyone signs in again |
| `LINK_SECRET` | makes the links | links already sent keep working, but can't be shown or copied again |

Change one with `npx wrangler secret put MANAGER_EMAILS`, which asks for the new value.

## Good to know

- Links hold the address of the site (`PUBLIC_URL`). Moving to another domain breaks every link already sent.
- `npx wrangler tail` shows what the Worker logs: what happened and error codes, never links, email addresses or anything typed.
- A sign-in code that never arrives shows up there as `sign_in.email_failed`, with the reason. Nobody is told on the page, because that would show who may sign in.
- D1 can go back to any minute of the last 30 days: `npx wrangler d1 time-travel info house-wayfinder --timestamp=<time>`, then `restore`. Deleted photos can't be brought back.
- If the address answers `error code: 1042` right after a deploy, run `npx wrangler triggers deploy`.
