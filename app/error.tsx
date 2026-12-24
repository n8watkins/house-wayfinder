'use client'

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="page">
      <main>
        <h1>Something went wrong</h1>
        <p>Nothing you saved is lost. Try again, or reload the page.</p>
        <button type="button" className="button primary" onClick={reset}>
          Try again
        </button>
      </main>
    </div>
  )
}
