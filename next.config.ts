import type { NextConfig } from 'next'
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare'

// Security headers and the content security policy are set by the Worker entry
// (worker/index.ts, lib/security/headers.ts), so they cover every page and API
// response. Static files get theirs from public/_headers.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // `next dev` would write notes for coding agents into this repository, and
  // the upgrade reminder can stop a build. Dependabot covers updates.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The share page's script and stylesheet are put into the page as text (lib/share/render.ts).
  turbopack: {
    rules: {
      '*.client.js': { condition: { query: '?raw' }, type: 'text' },
      '*.client.css': { condition: { query: '?raw' }, type: 'text' },
    },
  },
}

export default nextConfig

// Gives `next dev` the D1 and R2 bindings from wrangler.jsonc. Headers, offline
// use and size limits only run in the real Worker: use `npm run preview`.
void initOpenNextCloudflareForDev()
