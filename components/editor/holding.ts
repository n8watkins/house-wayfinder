/** Text that is in its box and nowhere else, because it was refused. */
const refusedBox = () => document.querySelector<HTMLTextAreaElement>('main [aria-invalid="true"]')
/** The name of a new place, typed but not added yet. */
const unaddedBox = () => document.querySelector<HTMLTextAreaElement>('main [data-unadded] textarea')

export const unsentBox = (): HTMLTextAreaElement | null => refusedBox() ?? unaddedBox()

let told: string | undefined

/**
 * Going on would lose such a text without a word, so this goes back to it
 * instead. A name that isn't added yet stops somebody only once: they have
 * read it then, and may not want it any more.
 */
export function isHeldBack(): boolean {
  const refused = refusedBox()
  const box = refused ?? unaddedBox()
  if (!box || (!refused && box.value === told)) return false
  told = box.value
  pointAt(box, 'center')
  return true
}

export function pointAt(element: HTMLElement, block: ScrollLogicalPosition): void {
  element.closest('details')?.setAttribute('open', '')
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block })
}
