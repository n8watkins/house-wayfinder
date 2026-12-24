// Prints the newest sign-in code from the local database, for `npm run dev`
// and `npm run preview`, where codes aren't emailed (EMAIL_TRANSPORT=outbox).
import { execFileSync } from 'node:child_process'

const output = execFileSync(
  'npx',
  ['wrangler', 'd1', 'execute', 'house-wayfinder', '--local', '--json', '--command', 'SELECT email, code, created_at FROM test_outbox ORDER BY id DESC LIMIT 1'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }
)
const row = JSON.parse(output)[0]?.results[0]
console.log(row ? `${row.code}  (for ${row.email}, ${new Date(row.created_at).toLocaleTimeString()})` : 'No codes yet: ask for one on the sign-in page.')
