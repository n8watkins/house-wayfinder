// Serves the production Worker build for the browser tests
// (playwright.config.ts): its own wrangler config and local state under
// .wrangler/e2e, so it never touches `npm run preview`'s data or .dev.vars.
// Test settings: sign-in codes go to the local outbox, and the burst limits are
// raised so parallel tests from one address aren't throttled.
// E2E_SKIP_BUILD=1 reuses the last build.
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

process.env.WRANGLER_SEND_METRICS = 'false'
process.env.WRANGLER_HIDE_BANNER = 'true'

const host = process.env.E2E_HOST ?? '127.0.0.2'
const port = process.env.E2E_PORT ?? '3141'
const dir = '.wrangler/e2e'
const state = `${process.cwd()}/${dir}/state`

const config = JSON.parse(
  readFileSync('wrangler.jsonc', 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')
)
config.main = '../../worker/index.ts'
config.assets.directory = '../../.open-next/assets'
config.d1_databases[0].migrations_dir = '../../migrations'
for (const limiter of config.ratelimits) limiter.simple.limit = 10_000
// The custom domain would make wrangler dev rewrite every request to it.
delete config.routes
delete config.secrets
config.vars = {
  ...config.vars,
  APP_ENV: 'test',
  PUBLIC_URL: `http://${host}:${port}`,
  EMAIL_TRANSPORT: 'outbox',
  // tests/e2e/support.ts makes addresses like these, one per test.
  MANAGER_EMAILS: Array.from({ length: 60 }, (_, i) => `manager${i}@example.com`).join(','),
  BETTER_AUTH_SECRET: 'browser-tests-only-not-used-anywhere-else-0123456789',
  LINK_SECRET: 'browser-tests-only-another-one-not-used-elsewhere-0123',
}
mkdirSync(dir, { recursive: true })
writeFileSync(`${dir}/wrangler.jsonc`, JSON.stringify(config, null, 2))
rmSync(state, { recursive: true, force: true })

const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' })
if (!process.env.E2E_SKIP_BUILD) run('npx', ['opennextjs-cloudflare', 'build'])
run('npx', ['wrangler', 'd1', 'migrations', 'apply', 'house-wayfinder', '--local', '-c', `${dir}/wrangler.jsonc`, '--persist-to', state])

const server = spawn(
  'npx',
  ['wrangler', 'dev', '-c', `${dir}/wrangler.jsonc`, '--ip', host, '--port', port, '--persist-to', state, '--log-level', 'warn', '--inspector-port', '0'],
  { stdio: 'inherit' }
)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal))
server.on('exit', (code) => process.exit(code ?? 0))
