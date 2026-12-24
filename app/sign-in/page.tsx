import type { Metadata } from 'next'
import { SignInForm } from '@/components/SignInForm'
import { safeNext } from '@/lib/next-address'

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } }

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams
  return (
    <div className="page">
      <header className="top">
        <div className="bar">
          <a href="/">House Wayfinder</a>
        </div>
      </header>
      <main>
        <h1>Sign in</h1>
        <SignInForm next={safeNext(next)} />
      </main>
    </div>
  )
}
