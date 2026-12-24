import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Editor } from '@/components/editor/Editor'
import { getHome } from '@/lib/server/homes'
import { HttpError } from '@/lib/server/http'
import { isId } from '@/lib/server/input'
import { listLinks } from '@/lib/server/links'
import { requireManager } from '@/lib/server/page'

export const metadata: Metadata = { title: 'Edit a home', robots: { index: false } }

export default async function HomePage({ params }: { params: Promise<{ home: string }> }) {
  const { home: homeId } = await params
  if (!isId(homeId)) notFound()
  const { env, session } = await requireManager(`/homes/${homeId}`)
  const owner = { managerId: session.userId, homeId }
  const [home, links] = await Promise.all([getHome(env.DB, owner), listLinks(env, owner)]).catch((error: unknown) => {
    if (error instanceof HttpError && error.code === 'not_found') notFound()
    throw error
  })
  return <Editor home={home} links={links} />
}
