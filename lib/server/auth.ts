import 'server-only'
import { betterAuth } from 'better-auth'
import { emailOTP } from 'better-auth/plugins'
import { errorName, log } from '../log'
import { sendSignInCode } from './email'

/**
 * Accounts and sessions with Better Auth on D1. One way in: a six-digit code
 * by email, for the addresses in MANAGER_EMAILS. Better Auth's own endpoints
 * aren't exposed; app/api/sign-in calls it from the server
 * (lib/server/sign-in.ts).
 */
export function createAuth(env: CloudflareEnv) {
  const https = new URL(env.PUBLIC_URL).protocol === 'https:'
  return betterAuth({
    appName: 'House Wayfinder',
    baseURL: env.PUBLIC_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: env.DB,
    trustedOrigins: [env.PUBLIC_URL],
    emailAndPassword: { enabled: false },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 10 * 60,
        allowedAttempts: 3,
        storeOTP: 'hashed',
        // Any address gets a code, so nothing here takes longer for a manager's. Only managers are sent theirs.
        sendVerificationOTP: async ({ email, otp }) => {
          if (!isManager(env, email)) return
          await sendSignInCode(env, email, otp).catch((error) => log.error('sign_in.email_failed', { code: errorName(error) }))
        },
      }),
    ],
    // 30 days from signing in, used or not: one emailed code a month.
    session: { expiresIn: 60 * 60 * 24 * 30, disableSessionRefresh: true },
    // Workers don't share memory between requests, so Better Auth's in-memory
    // limiter would count nothing. lib/server/sign-in.ts counts in D1 instead.
    rateLimit: { enabled: false },
    // The address a code is for is kept as a hash: anyone can type anyone's.
    verification: { storeIdentifier: 'hashed' },
    // Sessions keep neither the IP address nor the browser they came from.
    advanced: { useSecureCookies: https, ipAddress: { disableIpTracking: true } },
    telemetry: { enabled: false },
    // Its messages can hold an email address. lib/log.ts writes ours, which can't.
    logger: { disabled: true },
    databaseHooks: {
      user: { create: { before: async (user) => (isManager(env, user.email) ? { data: user } : false) } },
      session: { create: { before: async (session) => ({ data: { ...session, userAgent: null } }) } },
    },
  })
}

/** Who may sign in: the addresses in the MANAGER_EMAILS secret, separated by commas. */
export function isManager(env: Pick<CloudflareEnv, 'MANAGER_EMAILS'>, email: string): boolean {
  const wanted = email.trim().toLowerCase()
  return wanted !== '' && env.MANAGER_EMAILS.split(',').some((entry) => entry.trim().toLowerCase() === wanted)
}
