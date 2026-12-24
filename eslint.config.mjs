import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

/** Next's rules, plus the mistakes this app can't afford, caught before they are committed. */
const banned = [
  {
    selector: "CallExpression[callee.property.name='prepare'] > TemplateLiteral[expressions.length>0]",
    message: 'Build SQL with ? placeholders and bound values, never a template string with ${}.',
  },
  {
    // Joining on a fixed piece of SQL named in CAPITALS is fine.
    selector: "CallExpression[callee.property.name='prepare'] BinaryExpression > :not(Literal, BinaryExpression, Identifier[name=/^[A-Z_]+$/])",
    message: 'Build SQL with ? placeholders and bound values, never by joining on something that can change.',
  },
  {
    selector: "Literal[value=/^(x-forwarded-for|x-real-ip|true-client-ip|x-client-ip|forwarded)$/i]",
    message: 'Use clientIp() (CF-Connecting-IP); other IP headers are set by the client.',
  },
  {
    selector: "MemberExpression[object.name=/^(body|query|params|searchParams|data|parsed|input)$/][property.name=/^(user|manager)_?[iI]d$/]",
    message: 'Who someone is comes from the verified session only (lib/server/session.ts).',
  },
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: 'Nothing a person typed may become HTML.',
  },
]
const trustedCall = {
  selector: "CallExpression[callee.name='trusted']",
  message: 'Only lib/share/render.ts may mark HTML as trusted, and only its own script, style and icons.',
}

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Logs hold event names and counts, never content: lib/log.ts writes them.
      'no-console': 'error',
      'no-restricted-syntax': ['error', ...banned, trustedCall],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // Photos are already the right size, and next/image would need a paid service to resize them.
      '@next/next/no-img-element': 'off',
      // Full page loads between homes on purpose: each one starts from what the server has now.
      '@next/next/no-html-link-for-pages': 'off',
      '@next/next/no-location-assign-relative-destination': 'off',
    },
  },
  { files: ['lib/share/render.ts'], rules: { 'no-restricted-syntax': ['error', ...banned] } },
  // The share page's own script runs as it is written, on old phones too.
  {
    files: ['lib/share/*.client.js'],
    languageOptions: { sourceType: 'script', ecmaVersion: 2017 },
    rules: { 'no-var': 'off', 'prefer-rest-params': 'off' },
  },
  { files: ['public/s/sw.js'], languageOptions: { sourceType: 'script' } },
  { files: ['scripts/**', 'tests/**', '*.config.*'], rules: { 'no-console': 'off', 'no-restricted-syntax': 'off' } },
  // Playwright's fixtures are handed over with a function called `use`, which is not React's.
  { files: ['tests/e2e/**'], rules: { 'react-hooks/rules-of-hooks': 'off' } },
  globalIgnores(['.next/**', '.open-next/**', '.wrangler/**', 'next-env.d.ts', 'cloudflare-env.d.ts', 'playwright-report/**', 'test-results/**']),
])
