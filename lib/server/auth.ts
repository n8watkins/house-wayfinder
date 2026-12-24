import 'server-only'
import { betterAuth } from 'better-auth'
import { emailOTP } from 'better-auth/plugins'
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
        sendVerificationOTP: async ({ email, otp }) => sendSignInCode(env, email, otp),
      }),
    ],
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    // Workers don't share memory between requests, so Better Auth's in-memory
    // limiter would count nothing. lib/server/sign-in.ts counts in D1 instead.
    rateLimit: { enabled: false },
    advanced: {
      useSecureCookies: https,
      // Sessions don't keep the visitor's IP or browser.
      ipAddress: { disableIpTracking: true },
    },
    telemetry: { enabled: false },
    databaseHooks: {
      user: { create: { before: async (user) => (isManager(env, user.email) ? { data: user } : false) } },
    },
  })
}

/** Who may sign in: the addresses in the MANAGER_EMAILS secret, separated by commas. */
export function isManager(env: Pick<CloudflareEnv, 'MANAGER_EMAILS'>, email: string): boolean {
  const wanted = email.trim().toLowerCase()
  return wanted !== '' && env.MANAGER_EMAILS.split(',').some((entry) => entry.trim().toLowerCase() === wanted)
}
