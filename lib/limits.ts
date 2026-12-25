/** Every size and count limit in one place, shared by the browser and the server. */

export const TEXT_LIMITS = {
  propertyName: 60,
  contactName: 40,
  contactPhone: 28,
  frontText: 160,
  floorName: 40,
  label: 48,
  where: 120,
  notes: 700,
  step: 160,
  linkLabel: 60,
} as const

export const COUNT_LIMITS = {
  propertiesPerManager: 100,
  placesPerProperty: 40,
  stepsPerPlace: 20,
  floorsPerProperty: 10,
  photosPerProperty: 400,
  activeLinksPerProperty: 200,
} as const

/** What the browser makes from each photo, and what the server accepts. */
export const PHOTO = {
  /** Longest side of the large version, in pixels. */
  full: 1280,
  /** Longest side of the version that loads first on a weak signal. */
  small: 480,
  /** Largest side the server stores. */
  maxSide: 1600,
  maxFullBytes: 1_500_000,
  maxSmallBytes: 200_000,
} as const

/** Request bodies: JSON, and one photo in its two sizes. */
export const BODY_LIMITS = {
  json: 64 * 1024,
  photo: PHOTO.maxFullBytes + PHOTO.maxSmallBytes,
} as const

const DAY = 24 * 60 * 60 * 1000

/** How long a share link can work. There is no "forever": a forgotten link is the likeliest leak. */
export const LINK_DAYS = [1, 7, 30, 365] as const
export type LinkDays = (typeof LINK_DAYS)[number]
export const DEFAULT_LINK_DAYS: LinkDays = 7
/** A link that shows where the alarm is ends sooner. */
export const MAX_ALARM_LINK_DAYS = 30

/**
 * How long a phone may open its saved copy without reaching us. A phone that
 * never comes back online can't hear that a link was turned off, so this is
 * the longest a turned-off link can live on.
 */
const OFFLINE_MS = 30 * DAY
const OFFLINE_ALARM_MS = 7 * DAY

export const linkExpiry = (days: LinkDays, now: number) => now + days * DAY

export function offlineUntil(link: { expiresAt: number; includeAlarm: boolean }, now: number): number {
  return Math.min(link.expiresAt, now + (link.includeAlarm ? OFFLINE_ALARM_MS : OFFLINE_MS))
}

/** Sign-in codes and guesses, counted in D1 (lib/server/sign-in.ts). */
export const SIGN_IN_LIMITS = {
  /** What one network may do with one address, so a stranger somewhere else can't use up a manager's share. */
  codesPerHour: 5,
  guessesPerHour: 15,
  /** One network, whatever the address. */
  codesPerNetworkPerDay: 30,
  /** One address, whoever asks: nobody can fill a manager's inbox. */
  codesPerAddressPerHour: 20,
} as const
