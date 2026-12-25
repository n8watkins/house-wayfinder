import type { Metadata } from 'next'
import { AddExample } from '@/components/AddExample'
import { SignOut } from '@/components/SignOut'
import { StillHere } from '@/components/StillHere'
import { listHomes } from '@/lib/server/homes'
import { requireManager } from '@/lib/server/page'

export const metadata: Metadata = { title: 'Your homes', robots: { index: false } }

export default async function HomesPage() {
  const { env, session } = await requireManager('/homes')
  const homes = await listHomes(env.DB, session.userId)
  const names = homes.map(({ id, name }) => ({ id, name }))
  return (
    <div className="page">
      <header className="top">
        <div className="bar">
          <a href="/">House Wayfinder</a>
          <SignOut homes={names} />
        </div>
      </header>
      <main>
        <h1>Your homes</h1>
        <StillHere homes={names} />
        {homes.length === 0 ? (
          <p>None yet. Mapping one takes about 30 minutes, and you can stop and come back.</p>
        ) : (
          <ul className="homes">
            {homes.map((home) => (
              <li key={home.id}>
                {/* Full loads between homes, so the editor always starts from what is saved. */}
                <a href={`/homes/${home.id}`}>
                  <b>{home.name}</b>
                  <span>{home.activeLinks === 0 ? 'Not shared' : home.activeLinks === 1 ? '1 link works now' : `${home.activeLinks} links work now`}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <div className="buttons">
          <a className="button primary" href="/homes/new">
            Add a home
          </a>
          <AddExample />
        </div>
      </main>
    </div>
  )
}
