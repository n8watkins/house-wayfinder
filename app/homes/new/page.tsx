import type { Metadata } from 'next'
import { NewHomeForm } from '@/components/NewHomeForm'
import { requireManager } from '@/lib/server/page'

export const metadata: Metadata = { title: 'Add a home', robots: { index: false } }

export default async function NewHomePage() {
  await requireManager('/homes/new')
  return (
    <div className="page">
      <header className="top">
        <div className="bar">
          <a href="/homes">← All homes</a>
        </div>
      </header>
      <main>
        <h1>Add a home</h1>
        <NewHomeForm />
      </main>
    </div>
  )
}
