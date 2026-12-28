import type { Difference, Keep } from '../versions'
import { ApiError, isTemporary } from './api'
import type { Draft, Drafts } from './drafts'
import { Saver, type Outcome } from './saver'

/** Why something isn't saved, and what the person can do about it. */
export interface Problem {
  message: string
  /** Which box it is about, like "notes" or "steps.2". */
  field?: string
  /** Set while a person has to choose between two versions. Empty if the other side deleted it. */
  clashes?: Difference[]
}

/** How one kind of thing is shown, sent and compared. */
export interface Rules<T> {
  /** What is on the screen, or undefined if it isn't there. */
  read(): T | undefined
  show(value: T): void
  /** Takes it off the screen. */
  drop(): void
  /** Sends it, along with what the server had when the edit began, and answers with what it has now. */
  send(value: T, from: T | undefined): Promise<T>
  isSame(one: T, other: T): boolean
  /** Puts two versions together. `known` is what the others can have had from this side. */
  merge(known: T[], mine: T, theirs: T, keep: Keep): { value: T; clashes: Difference[] }
  /** The same thing, to be added again after it was deleted. */
  asNew(value: T): T
}

/** What an item needs from the home it is part of. */
export interface ItemHome {
  drafts: Drafts
  /** Asks the server what it has now, and lets this item meet it. */
  compare(): Promise<void>
  setProblem(key: string, problem: Problem | null): void
  onChange(): void
  onSaved(): void
  onSignedOut(): void
}

/** Enough to recognise a save whose answer got lost some tries ago. */
const VERSIONS_KEPT = 30

/**
 * One thing that saves itself: a detail of the home, a place or a floor plan.
 * It remembers what its edit began from and what it has sent since, so it can
 * tell its own saves from somebody else's, and it only asks a person to choose
 * when both sides changed the same thing.
 */
export class Item<T> {
  /** What the edit that isn't saved yet began from, and what was sent since. Null when the server has everything. */
  #edit: Omit<Draft<T>, 'mine'> | null = null
  /** The other side's version, while a person has to choose. Null if they deleted it. */
  #theirs: T | null | undefined
  readonly #saver: Saver

  constructor(
    readonly key: string,
    readonly rules: Rules<T>,
    readonly home: ItemHome
  ) {
    this.#saver = new Saver(
      () => this.#save(),
      () => home.onChange()
    )
  }

  get status(): Saver['status'] {
    return this.#saver.status
  }

  /** Something the person did. */
  change(value: T, after?: number): void {
    this.#edit ??= { from: this.rules.read(), sent: [] }
    this.#keep(value)
    if (this.#theirs !== undefined) this.meet(this.#theirs ?? undefined)
    else this.#saver.request(after)
  }

  /**
   * Picks up an edit that an earlier visit couldn't save. It isn't compared with
   * what is on the page: that visit can have saved something after the server
   * drew it. Sending the edit tells.
   */
  restore({ mine, ...edit }: Draft<T>): void {
    this.#edit = edit
    this.#keep(mine)
  }

  /** Takes in what the server has now. */
  meet(theirs: T | undefined): void {
    const mine = this.rules.read()
    if (!this.#edit || mine === undefined) {
      if (theirs === undefined) return this.rules.drop()
      // Not simply theirs: that would take away a space somebody has just typed.
      const value = mine === undefined ? theirs : this.rules.merge([mine], mine, theirs, 'theirs').value
      if (JSON.stringify(mine) !== JSON.stringify(value)) this.rules.show(value)
      return
    }
    const { from, sent } = this.#edit
    if (theirs === undefined) return from === undefined ? this.#saver.request(0) : this.#ask(null, []) // it never arrived, or was deleted
    const { value, clashes } = this.rules.merge(this.#known(), mine, theirs, 'mine')
    // Has nothing arrived yet? Then all that was sent still can.
    const coming = from !== undefined && this.rules.isSame(from, theirs) ? sent : []
    if (clashes.length > 0) this.#ask(theirs, clashes)
    else if (this.#goOnFrom(theirs, value, coming)) this.#saver.request(0)
  }

  /** The versions that the server can have had from this device, or had before. */
  #known(): T[] {
    return this.#edit ? [this.#edit.from, ...this.#edit.sent].filter((version) => version !== undefined) : []
  }

  #ask(theirs: T | null, clashes: Difference[]): void {
    this.#theirs = theirs
    this.home.setProblem(this.key, { message: 'This was changed somewhere else.', clashes })
  }

  /** The person has chosen. */
  settle(keep: Keep): void {
    const mine = this.rules.read()
    const theirs = this.#theirs
    if (!this.#edit || mine === undefined || theirs === undefined) return
    if (theirs === null && keep === 'theirs') {
      this.forget()
      return this.rules.drop()
    }
    if (theirs === null) {
      this.#clearChoice()
      this.#edit = { sent: [] }
      this.#keep(this.rules.asNew(mine))
    } else if (!this.#goOnFrom(theirs, this.rules.merge(this.#known(), mine, theirs, keep).value)) return
    this.#saver.request(0)
  }

  /** The server has `theirs` and the person wants `value`. Answers whether that still has to be saved. */
  #goOnFrom(theirs: T, value: T, sent: T[] = []): boolean {
    this.#clearChoice()
    if (this.rules.isSame(value, theirs)) {
      this.#edit = null
      this.home.drafts.remove(this.key)
      this.rules.show(value)
      return false
    }
    this.#edit = { from: theirs, sent }
    this.#keep(value)
    return true
  }

  #clearChoice(): void {
    if (this.#theirs === undefined) return
    this.#theirs = undefined
    this.home.setProblem(this.key, null)
  }

  #keep(value: T): void {
    this.rules.show(value)
    this.home.drafts.write(this.key, { mine: value, ...this.#edit! })
  }

  async #save(): Promise<Outcome> {
    const sending = this.rules.read()
    if (!this.#edit || sending === undefined || this.#theirs !== undefined) return 'stop'
    const { from, sent } = this.#edit
    // Noted before it goes: it can arrive even if the answer doesn't.
    if (!sent.some((version) => this.rules.isSame(version, sending))) {
      this.#edit = { from, sent: [...sent.slice(-VERSIONS_KEPT), sending] }
      this.#keep(sending)
    }
    try {
      const saved = await this.rules.send(sending, from)
      this.home.setProblem(this.key, null)
      this.home.onSaved()
      const now = this.rules.read()
      // Edits made while this was on its way are still unsaved, and have asked to be.
      if (now !== undefined) this.#goOnFrom(saved, this.rules.merge([sending], now, saved, 'mine').value)
      return 'done'
    } catch (error) {
      return this.#onError(error)
    }
  }

  async #onError(error: unknown): Promise<Outcome> {
    if (isTemporary(error)) return 'retry'
    if (!(error instanceof ApiError)) throw error
    if (error.code === 'unauthorized') this.home.onSignedOut()
    else if (error.code === 'changed_elsewhere' || error.code === 'not_found') {
      try {
        await this.home.compare()
      } catch (problem) {
        return this.#onError(problem)
      }
    } else this.home.setProblem(this.key, { message: error.message, field: error.field })
    return 'stop'
  }

  /** Saves now, if there is anything to save, and waits for the answer. */
  async flush(): Promise<void> {
    if (this.#edit && this.#theirs === undefined && this.status === 'idle') this.#saver.request(0)
    await this.#saver.flush()
  }

  /** Waits for a save that is on its way and doesn't start another. Answers whether the server may have this thing. */
  async stop(): Promise<boolean> {
    await this.#saver.stop()
    return !this.#edit || this.#edit.from !== undefined || this.#edit.sent.length > 0
  }

  /** Drops what isn't saved. */
  forget(): void {
    this.#clearChoice()
    this.#edit = null
    this.home.drafts.remove(this.key)
  }
}
