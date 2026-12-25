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

  /** Saves right away, if there is anything to save, and waits until that is done or there is no signal. */
  async flush(): Promise<void> {
    while (this.#running || this.#pending) {
      this.#running ??= this.#send()
      await this.#running
      if (this.status === 'waiting') return
    }
  }

  /** Lets a save that is on its way arrive, and forgets about any others. */
  async stop(): Promise<void> {
    const forget = () => {
      clearTimeout(this.#timer)
      this.#pending = false
    }
    forget()
    await this.#running
    forget()
    this.#set('idle')
  }

  async #send(): Promise<void> {
    clearTimeout(this.#timer)
    this.#pending = false
    this.#set('busy')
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
