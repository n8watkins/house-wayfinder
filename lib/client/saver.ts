export type Outcome = 'done' | 'retry' | 'stop'

const RETRY_AFTER = [2_000, 5_000, 15_000, 30_000]

/**
 * Saves one thing by itself: after a pause in typing, never twice at once, and
 * again and again while there is no signal. There are no Save buttons.
 */
export class Saver {
  #timer: ReturnType<typeof setTimeout> | undefined
  #running: Promise<void> | null = null
  /** Something changed since the last save set off. */
  #pending = false
  #failures = 0
  status: 'idle' | 'busy' | 'waiting' = 'idle'

  /** `save` sends whatever is current and never throws; `onChange` hears about the status. */
  constructor(
    readonly save: () => Promise<Outcome>,
    readonly onChange: () => void
  ) {}

  /** Something changed: save it shortly. */
  request(after = 800): void {
    this.#pending = true
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => void this.flush(), after)
    if (!this.#running) this.#set('busy')
  }

  /** Saves right away, if there is anything to save. */
  async flush(): Promise<void> {
    while (this.#running) await this.#running
    if (!this.#pending) return
    clearTimeout(this.#timer)
    this.#pending = false
    this.#set('busy')
    this.#running = this.#send()
    await this.#running
  }

  async #send(): Promise<void> {
    const outcome = await this.save()
    this.#running = null
    if (outcome === 'retry') {
      this.#pending = true
      clearTimeout(this.#timer)
      this.#timer = setTimeout(() => void this.flush(), RETRY_AFTER[Math.min(this.#failures++, RETRY_AFTER.length - 1)])
      this.#set('waiting')
      return
    }
    this.#failures = 0
    if (!this.#pending) this.#set('idle')
  }

  #set(status: Saver['status']): void {
    if (this.status === status) return
    this.status = status
    this.onChange()
  }
}
