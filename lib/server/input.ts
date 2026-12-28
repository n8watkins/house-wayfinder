import 'server-only'
import { z } from 'zod'
import { codeMessage, findCode, FRONT_DOOR, HOME_NAME } from '../guard'
import { aboutPlace, KINDS } from '../kinds'
import { COUNT_LIMITS, LINK_DAYS, MAX_ALARM_LINK_DAYS, PHOTO, TEXT_LIMITS } from '../limits'
import type { HomeDetail } from '../model'
import { cleanLine, cleanLines, isPhone } from '../text'
import { HttpError, readJson } from './http'

/**
 * What the API accepts. Every line a manager can type passes through here,
 * where it is cleaned, measured and checked for codes, whatever the browser
 * already did.
 */
export const isId = (value: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
const id = z.string().refine(isId)
const line = (max: number) => z.string().max(max * 4).transform(cleanLine).pipe(z.string().max(max))
const lines = (max: number) => z.string().max(max * 4).transform(cleanLines).pipe(z.string().max(max))
const fraction = z.number().min(0).max(1)
const point = z.object({ x: fraction, y: fraction })

const name = line(TEXT_LIMITS.propertyName).pipe(z.string().min(1))
const label = line(TEXT_LIMITS.label).pipe(z.string().min(1))
const phone = line(TEXT_LIMITS.contactPhone).refine((value) => value === '' || isPhone(value))

const newHome = z.object({
  id,
  name,
  contactName: line(TEXT_LIMITS.contactName),
  contactPhone: phone,
  /** The places to start with, still to be mapped. */
  places: z.array(z.object({ kind: z.enum(KINDS), label })).max(20),
})

/** What a line was, only to compare it with what is stored. */
const was = z.string().transform(cleanLine)

/** One detail, and what it was before. */
const homeChange = z
  .object({
    name,
    contactName: line(TEXT_LIMITS.contactName),
    contactPhone: phone,
    frontText: line(TEXT_LIMITS.frontText),
    frontPhotoId: id.nullable(),
  })
  .partial()
  .extend({ was: was.nullable() })
  .refine((change) => Object.keys(change).length === 2)

const place = z
  .object({
    kind: z.enum(KINDS),
    label,
    absent: z.boolean(),
    where: line(TEXT_LIMITS.where),
    notes: lines(TEXT_LIMITS.notes),
    steps: z
      .array(z.object({ id: z.string().min(1).max(36), text: line(TEXT_LIMITS.step), photoId: id.nullable(), mark: point.nullable() }))
      .max(COUNT_LIMITS.stepsPerPlace),
    pin: point.extend({ floorId: id }).nullable(),
    /** The version this was edited from; 0 for a new place. */
    rev: z.number().int().min(0),
  })
  .refine((value) => !value.absent || value.kind === 'gas')

const floor = z.object({
  name: line(TEXT_LIMITS.floorName).pipe(z.string().min(1)),
  photoId: id,
  /** What this was edited from; null for a new floor. */
  was: z.object({ name: was, photoId: id }).nullable(),
})

const link = z
  .object({ id, label: line(TEXT_LIMITS.linkLabel), days: z.literal(LINK_DAYS), includeAlarm: z.boolean() })
  .refine((value) => !value.includeAlarm || value.days <= MAX_ALARM_LINK_DAYS)

const email = z.string().max(400).transform((value) => value.trim().toLowerCase()).pipe(z.email().max(254))
const codeRequest = z.object({ email })
const signIn = z.object({ email, code: z.string().transform((value) => value.replace(/\D/g, '')).pipe(z.string().length(6)) })

const photo = z.object({
  small: z.coerce.number().int().min(128).max(PHOTO.maxSmallBytes),
  taken: z.coerce.number().int().min(0).max(8.64e15).nullable(),
  added: z.coerce.number().int().min(0).max(8.64e15),
})

export type NewHome = z.infer<typeof newHome>
export type PlaceInput = z.infer<typeof place>
export type LinkInput = z.infer<typeof link>
export type FloorInput = z.infer<typeof floor>
export interface HomeChange {
  detail: HomeDetail
  value: string | null
  was: string | null
}

async function read<T>(schema: z.ZodType<T>, request: Request): Promise<T> {
  return check(schema, await readJson(request))
}

function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value)
  if (parsed.success) return parsed.data
  throw new HttpError('bad_request', { field: parsed.error.issues[0]?.path.join('.') })
}

/** Refuses text that looks like an alarm or door code. There is no way round it. */
function noCodes(fields: Record<string, string | undefined>, about?: string): void {
  for (const [field, text] of Object.entries(fields)) {
    const hit = text && findCode(text, about)
    if (hit) throw new HttpError('looks_like_code', { field, message: codeMessage(hit.found) })
  }
}

export async function readNewHome(request: Request): Promise<NewHome> {
  const input = await read(newHome, request)
  noCodes({ name: input.name }, HOME_NAME)
  noCodes({ contactName: input.contactName })
  for (const { label } of input.places) noCodes({ places: label })
  return input
}

export async function readHomeChange(request: Request): Promise<HomeChange> {
  const { was, ...change } = await read(homeChange, request)
  noCodes({ name: change.name }, HOME_NAME)
  noCodes({ contactName: change.contactName })
  noCodes({ frontText: change.frontText }, FRONT_DOOR)
  const [[detail, value]] = Object.entries(change) as [[HomeDetail, string | null]]
  return { detail, value, was }
}

export async function readPlace(request: Request): Promise<PlaceInput> {
  const input = await read(place, request)
  noCodes({ label: input.label })
  noCodes(
    { where: input.where, notes: input.notes, ...Object.fromEntries(input.steps.map((step, i) => [`steps.${i}`, step.text])) },
    aboutPlace(input)
  )
  return input
}

export async function readFloor(request: Request): Promise<FloorInput> {
  const input = await read(floor, request)
  noCodes({ name: input.name })
  return input
}

export async function readLink(request: Request): Promise<LinkInput> {
  const input = await read(link, request)
  noCodes({ label: input.label })
  return input
}

export const readCodeRequest = (request: Request) => read(codeRequest, request)
export const readSignIn = (request: Request) => read(signIn, request)

/** A photo's details travel in the address, because its body is the picture. */
export function readPhotoDetails(request: Request) {
  const query = new URL(request.url).searchParams
  return check(photo, { small: query.get('small'), taken: query.get('taken'), added: query.get('added') })
}
