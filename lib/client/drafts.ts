/**
 * Unsaved edits, kept in the browser until the server has them, so nothing
 * typed in a basement is lost when the page closes. Text that looks like a code
 * never gets this far (components/GuardedField.tsx).
 */
const PREFIX = 'hw:draft:'

export class Drafts {
  readonly #prefix: string

  constructor(homeId: string) {
    this.#prefix = `${PREFIX}${homeId}:`
  }

  write(key: string, value: unknown): void {
    try {
      localStorage.setItem(this.#prefix + key, JSON.stringify(value))
    } catch {
      // Private browsing or no room: the edit is still on screen and still being sent.
    }
  }

  remove(key: string): void {
    try {
      localStorage.removeItem(this.#prefix + key)
    } catch {
      // Nothing was kept in the first place.
    }
  }

  all(): [key: string, value: unknown][] {
    try {
      return keys(this.#prefix).flatMap((key) => {
        const value = localStorage.getItem(key)
        return value ? [[key.slice(this.#prefix.length), JSON.parse(value) as unknown]] : []
      })
    } catch {
      return []
    }
  }
}

const keys = (prefix: string) => Object.keys(localStorage).filter((key) => key.startsWith(prefix))

export function countDrafts(): number {
  try {
    return keys(PREFIX).length
  } catch {
    return 0
  }
}

export function forgetDrafts(): void {
  try {
    for (const key of keys(PREFIX)) localStorage.removeItem(key)
  } catch {
    // Nothing kept.
  }
}
