import 'server-only'
import { isProduction } from './env'

/**
 * Sign-in codes. Production sends through Cloudflare Email Service (the
 * `send_email` binding, so there is no API key). Local and test runs set
 * EMAIL_TRANSPORT=outbox and the code is kept in D1's test_outbox table, for
 * `npm run code` and the browser tests; a production Worker refuses the outbox.
 */
export async function sendSignInCode(env: CloudflareEnv, to: string, code: string): Promise<void> {
  if (env.EMAIL_TRANSPORT === 'outbox') {
    if (isProduction(env)) throw new Error('EMAIL_TRANSPORT=outbox is for local runs only')
    await env.DB.prepare('INSERT INTO test_outbox (email, code, created_at) VALUES (?, ?, ?)')
      .bind(to, code, Date.now())
      .run()
    return
  }
  await env.EMAIL.send({
    to,
    from: { email: env.EMAIL_FROM, name: 'House Wayfinder' },
    subject: `${code} is your House Wayfinder code`,
    text: [
      `Your sign-in code is ${code}`,
      '',
      'It works once and ends in 10 minutes. We never ask for it by phone or message.',
      "If you didn't ask for it, ignore this email: nobody can sign in without the code.",
    ].join('\n'),
    html: codeEmail(code),
  })
}

/** `code` is six digits we made ourselves; nothing typed by anyone goes into this email. */
function codeEmail(code: string): string {
  return `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,sans-serif;color:#000000">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:460px" cellpadding="0" cellspacing="0"><tr><td>
<p style="margin:0 0 16px;font-size:18px">Your House Wayfinder sign-in code is</p>
<p style="margin:0 0 16px;font-size:40px;font-weight:700;letter-spacing:6px">${code}</p>
<p style="margin:0;font-size:16px;line-height:1.5">It works once and ends in 10 minutes. We never ask for it by phone or message. If you didn’t ask for it, ignore this email: nobody can sign in without the code.</p>
</td></tr></table></td></tr></table></body></html>`
}
