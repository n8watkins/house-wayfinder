import { ICONS } from '@/lib/icons'
import type { Kind } from '@/lib/kinds'

/** The sign for a kind of place: its icon on the utility's colour. */
export function Sign({ kind }: { kind: Kind }) {
  return (
    <span className={`badge ${kind}`} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path fillRule="evenodd" d={ICONS[kind]} />
      </svg>
    </span>
  )
}
