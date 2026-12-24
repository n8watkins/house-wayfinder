/** Where to go after signing in: back to a page of the editor, and never to another site. */
export function safeNext(next: string | string[] | undefined): string {
  return typeof next === 'string' && /^\/homes(?:\/[\w-]+)?(?:\?[\w=&-]*)?$/.test(next) ? next : '/homes'
}
