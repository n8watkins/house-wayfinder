import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { headers } from 'next/headers'
import type { ReactNode } from 'react'
import './globals.css'

/** Atkinson Hyperlegible Next, drawn by the Braille Institute for people with low vision (app/fonts/OFL.txt). */
const hyperlegible = localFont({
  src: './fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2',
  weight: '200 800',
  variable: '--font-hyperlegible',
  display: 'swap',
})

export const metadata: Metadata = {
  title: { default: 'House Wayfinder', template: '%s | House Wayfinder' },
  description: 'Map a home once, so anyone can walk straight to the water shutoff, the electrical panel or the gas valve.',
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, colorScheme: 'only light', themeColor: '#ffffff' }

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading the request makes every page render per request, so each gets the
  // nonce its scripts need (worker/index.ts).
  await headers()
  return (
    <html lang="en" className={hyperlegible.variable}>
      <body>{children}</body>
    </html>
  )
}
