import { defineCloudflareConfig } from '@opennextjs/cloudflare'

// Every page is rendered per request (each depends on who is asking and carries
// a fresh CSP nonce), so there is no page cache to configure.
export default defineCloudflareConfig({})
