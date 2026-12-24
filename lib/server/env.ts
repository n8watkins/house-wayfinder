import 'server-only'
import { getCloudflareContext } from '@opennextjs/cloudflare'

/** The Worker's bindings and settings for this request. */
export function getEnv(): CloudflareEnv {
  return getCloudflareContext().env
}

/** Carries on after the answer has been sent (an email, a clean-up). */
export function afterResponse(work: Promise<unknown>): void {
  getCloudflareContext().ctx.waitUntil(work)
}

/** Whether this Worker is running the production configuration. */
export function isProduction(env: CloudflareEnv): boolean {
  return env.APP_ENV === 'production'
}
