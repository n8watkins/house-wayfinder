/** Every error the API can answer with, and what the person is told. Shared by the server and the browser. */
export const ERRORS = {
  unauthorized: { status: 401, message: 'You have been signed out. Sign in again to carry on.' },
  forbidden: { status: 403, message: 'That request did not come from this site.' },
  bad_request: { status: 400, message: 'That request was not valid.' },
  not_found: { status: 404, message: 'That is not here any more. It may have been deleted.' },
  too_large: { status: 413, message: 'That is too large to save.' },
  rate_limited: { status: 429, message: 'That was a lot at once. Wait a minute and try again.' },
  not_a_photo: { status: 415, message: 'That file is not a photo we can use. Try taking a new photo.' },
  looks_like_code: { status: 422, message: 'That looks like a code, so it was not saved.' },
  changed_elsewhere: { status: 409, message: 'This was changed somewhere else.' },
  in_use: { status: 409, message: 'A place on this map still uses that.' },
  too_many: { status: 409, message: 'This property has reached its limit for those.' },
  sign_in_failed: { status: 400, message: 'That code did not work. Check the newest email, or send a new code.' },
  internal: { status: 500, message: 'Something went wrong on our side. Try again.' },
} as const satisfies Record<string, { status: number; message: string }>

export type ErrorCode = keyof typeof ERRORS

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && Object.hasOwn(ERRORS, value)
}
