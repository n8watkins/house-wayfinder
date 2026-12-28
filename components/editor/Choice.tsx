'use client'

import { useEditor } from './context'

interface ChoiceProps {
  /** Which thing it is about: a key of `problems`. */
  about: string
  /** What the page calls it: "This place". */
  what: string
}

/** What is wrong with one thing. When it was changed in two places at once, the person chooses between them here. */
export function Choice({ about, what }: ChoiceProps) {
  const { store, problems } = useEditor()
  const problem = problems[about]
  if (!problem) return null
  if (!problem.clashes) {
    return (
      <p className="error unsettled" role="alert" tabIndex={-1}>
        {problem.message}
      </p>
    )
  }
  const wasDeleted = problem.clashes.length === 0
  return (
    <div className="confirm unsettled" role="alert" tabIndex={-1}>
      <p>
        {what} was {wasDeleted ? 'deleted' : 'changed'} somewhere else{wasDeleted ? '' : ', so there are two versions'}. Your changes are kept on this
        device until you choose.{wasDeleted && about.startsWith('floor:') && ' Its pins are gone, so drop them again if you keep it.'}
      </p>
      {!wasDeleted && (
        <>
          <ul className="versions">
            {problem.clashes.map(({ what: part, mine, theirs }) => (
              <li key={part}>
                <b>{part}.</b> Yours: {mine}. The other: {theirs}.
              </li>
            ))}
          </ul>
          <p>Everything else is kept from both.</p>
        </>
      )}
      <div className="buttons">
        <button type="button" className="button" onClick={() => store.settle(about, 'mine')}>
          Keep mine
        </button>
        <button type="button" className="button" onClick={() => store.settle(about, 'theirs')}>
          {wasDeleted ? 'Delete it here too' : 'Use the other version'}
        </button>
      </div>
    </div>
  )
}
