import { ICONS } from '@/lib/icons'
import type { Kind } from '@/lib/kinds'
import { flagShape, ringShape } from '@/lib/marks'
import type { Photo, Point } from '@/lib/model'

/** The ring on a route photo, exactly as the share page draws it. */
export function Ring({ photo, at }: { photo: Photo; at: Point }) {
  const { cx, cy, r, edge, line } = ringShape(photo, at)
  return (
    <>
      <circle className="ring-edge" cx={cx} cy={cy} r={r} strokeWidth={edge} />
      <circle className="ring" cx={cx} cy={cy} r={r} strokeWidth={line} />
    </>
  )
}

/** The flag on a floor plan, exactly as the share page draws it. The ones that aren't being placed are faint and have no ring. */
export function Flag({ photo, at, kind, chosen }: { photo: Photo; at: Point; kind: Kind; chosen: boolean }) {
  const { ring, pole, flag, icon, dot } = flagShape(photo, at)
  return (
    <g className={kind} opacity={chosen ? undefined : 0.45}>
      {chosen && (
        <>
          <circle className="ring-edge" cx={dot.cx} cy={dot.cy} r={ring.r} strokeWidth={ring.edge} />
          <circle className="ring" cx={dot.cx} cy={dot.cy} r={ring.r} strokeWidth={ring.line} />
        </>
      )}
      <line className="pole" x1={pole.x} y1={pole.y1} x2={pole.x} y2={pole.y2} strokeWidth={pole.line} />
      <rect className="flag" x={flag.x} y={flag.y} width={flag.width} height={flag.height} strokeWidth={flag.line} />
      <path className="flag-icon" fillRule="evenodd" transform={icon} d={ICONS[kind]} />
      <circle className="dot" cx={dot.cx} cy={dot.cy} r={dot.r} strokeWidth={dot.line} />
    </g>
  )
}
