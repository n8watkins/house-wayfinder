/** A short address for the example map. */
export function GET(): Response {
  return new Response(null, { status: 307, headers: { Location: '/s/demo' } })
}
