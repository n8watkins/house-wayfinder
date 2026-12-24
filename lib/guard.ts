/**
 * The code guard: refuses text that looks like an alarm, door, gate, garage,
 * lockbox, safe or Wi-Fi code. Anyone with a share link can read what a
 * manager types, so codes are never stored. The browser runs it while the
 * manager types; the server runs it again on every write.
 *
 * It catches honest mistakes, not someone set on getting round it, and it
 * can't read photos. The interface says so in both places.
 *
 * How it works: numbers that say what they are ("breaker 14", "built 1987",
 * "call 555-0148") are blanked out first, then a short list of rules looks for
 * what is left. tests/unit/guard.test.ts holds the phrases it must refuse and
 * the ones it must allow: add every miss or false alarm there.
 */
export interface GuardHit {
  /** The part that looks like a code, to show back to the person typing. */
  found: string
  rule: string
}

const DIGIT_WORDS: Record<string, string> = {
  zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4',
  five: '5', six: '6', seven: '7', eight: '8', nine: '9',
}
const DIGIT_WORD = `(?:${Object.keys(DIGIT_WORDS).join('|')})`
/** "four eight two one" */
const SPELLED_OUT = new RegExp(`\\b${DIGIT_WORD}(?:[\\s,-]+${DIGIT_WORD}){2,}\\b`, 'g')

/** Numbers that say what they are. */
const HARMLESS: RegExp[] = [
  // Phone numbers: 512-555-0148, call 555-0148, dial 911
  /(?:\+?1[ .-]?)?\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/g,
  /\b(?:call|text|phone|tel|ring|dial)\b[^\d\n]{0,20}(?:\+?1?\d{10}|\d{3}[ .-]\d{4}|[89]11)\b/g,
  // Codes that open nothing: error code 4821, paint code, zip code
  /\b(?:zip|postal|area|error|fault|trouble|paint|colou?r|part|product|building|electrical|plumbing|fire|qr|bar|dress) ?codes?\b(?: is|:)?(?: [a-z]*\d[\w-]*)?/g,
  // Named numbers: breaker 14, meter 0045123, model HX4821, filter size 16 25 1
  /\b(?:breakers?|circuits?|meter|model|serial|unit|suite|apartment|apt|room|zones?|floor|level|tank|filter|valve tag|tag|part|page|photo|step|figure|item|sku|permit|policy|account|route|highway|hwy|version|size|lot)(?: (?:no\.?|number|id|is|reads?))*[ :#]*(?:[a-z]{0,4}-?\d[\w-]*)(?:(?: |,| and| or| to| &| x|-)+\d+\b)*/g,
  // Years: built 1987, installed in 2019, a 1994 addition
  /\b(?:built|since|installed|replaced|dated|made|renovated|remodel(?:l)?ed|added|updated|serviced|inspected|circa|from|around|early|late|(?<!\b(?:punch|type|key|put|enter|tap|dial) )in|jan\w*|feb\w*|mar\w*|apr\w*|may|june?|july?|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)(?: in| about| around)? (?:19|20)\d\d\b/g,
  /\b(?:19[5-9]|20[0-3])\d (?:model|build|addition|remodel|renovation|house|home|system|wing)\b/g,
  /\b(?:to|meets?|per|under|by) (?:the )?(?:19|20)\d\d (?:\w+ )?code\b/g,
  // Dates, times, prices
  /\b\d{1,2}[/.]\d{1,2}[/.](?:\d{4}|\d{2})\b|\b\d{1,2}:\d{2}\b|\b24\/7\b|\$ ?\d[\d,.]*/g,
  // Measurements and counts: 24 inch, 3/4", 200 amp, 12 times, 2 buttons
  /\b\d[\d,.]*(?:[ -]?\d+\/\d+)?[ -]?(?:"|'|%|°|(?:inch(?:es)?|ft|feet|foot|yards?|yds?|mm|cm|met(?:er|re)s?|miles?|gal(?:lons?)?|lit(?:er|re)s?|psi|btu|k?w|watts?|volts?|amps?|lbs?|pounds|kg|sq(?:uare)?\.? ?(?:ft|feet)|degrees?|deg)\b)/g,
  /(?<![\d.,-])\d{1,3}(?:[ -]?\d+\/\d+)?[ -]?(?:m|v|a|times|steps?|stairs?|doors?|buttons?|digits?|minutes?|mins?|seconds?|secs?|hours?|hrs?|days?|am|pm|turns?|paces)\b/g,
]

const CODE_WORD = String.raw`\b(?:pass ?(?:codes?|words?|phrases?)|\w*codes?|combos?|combinations?|pins?|pwd|pw)\b`
/** Things a code opens. A "gate valve" is plumbing, and "safe to close" isn't a safe. */
const LOCKED_THING = String.raw`\b(?:alarm|key ?pad|key ?box|lock ?box(?:es)?|gate(?! valve)|garage|door|padlock|dead ?bolt|locks?|(?<!not |is |it's )safe(?! to| for)|wi-?fi|wireless|ssid|opener|entry|entrance|security|(?:dis)?arm|unlocks?|intercom)\b`
/** 3 to 10 digits, however they are spaced: 4821, 4 8 2 1, 48-21 */
const NUMBER = String.raw`\d(?:[ ,.\-]{0,2}\d){2,9}`
const NUMBER_4_TO_8 = String.raw`(?<![\d-])\d(?:[ .\-]?\d){3,7}(?![\d-])`
/** After "password is": words that start an explanation, not a password. */
const NOT_A_PASSWORD = String.raw`(?!(?:ask|call|text|on|in|with|from|written|not|by|the|posted|kept|available|changed?|never|taped|printed|under|at|behind|inside|same|held|given|gives|sent|unknown|different|needed|required|your|a|an|and|or|to|for|will|is|was|please|see|locked|with|no|none)\b)`

const RULES: [name: string, pattern: RegExp][] = [
  ['only-digits', /^\W*\d(?:[ .\-]?\d){3,7}\W*$/],
  ['code-then-number', new RegExp(`${CODE_WORD}[^\\d\\n]{0,40}?(${NUMBER})`)],
  ['number-then-code', new RegExp(`(${NUMBER})[^\\d\\n]{0,30}?${CODE_WORD}`)],
  ['password-word', new RegExp(String.raw`\b(?:pass ?(?:code|word|phrase)|pwd|pw)\b(?: (?:is|are)|\s*[:=]| -)\s*["'“]?${NOT_A_PASSWORD}([^\s"'”]{3,})`)],
  ['mixed-code', new RegExp(String.raw`(?:${CODE_WORD}|(?:wi-?fi|ssid|network)(?:[^\n]{0,40}[/,])?)(?: (?:is|are))?\s*[:=]?\s*["'“]?((?=[a-z\-]*\d)(?=\d*[a-z])[a-z\d!@$%&*_\-]{4,})`)],
  ['keypad-symbol', /(\d{3,8} ?[#*]|(?<!\w)\*\d{3,8}|\d{4,8}(?:,| then| and| followed by| plus)* (?:the )?(?:pound|hash|star|asterisk)\b)/],
  ['typed-number', new RegExp(String.raw`\b(?:enter|punch|type|key in|dial|input|press|push|hit|tap)\b(?: \w+){0,3}?[ :,]*(?:[*#]|star|pound)?[ ,]*(?:then )?(${NUMBER})`)],
  ['use-number', new RegExp(String.raw`\b(?:use|try)\b (${NUMBER_4_TO_8})`)],
  ['place-then-number', new RegExp(`${LOCKED_THING}[^\\d\\n]{0,40}?(${NUMBER_4_TO_8})`)],
  ['number-then-place', new RegExp(`(${NUMBER_4_TO_8})[^\\d\\n]{0,40}?${LOCKED_THING}`)],
  ['dial-combination', new RegExp(String.raw`(?:${LOCKED_THING}|${CODE_WORD})[^\n]{0,40}?(?<!\d)(\d{1,2}(?:\s*[-, ]\s*\d{1,2}){2})(?!\d)`)],
  ['left-right', /((?:\b(?:left|right|clockwise|counterclockwise|cw|ccw|l|r)\W*(?:to )?\d{1,2}\b\W*(?:then |and )?){3})/],
]

/** Rules that also apply when the place itself is the locked thing ("4821" typed under an alarm). */
const USES_CONTEXT = /^(?:place|code|dial)/

function normalise(text: string): string {
  return text
    .normalize('NFKC') // full-width digits become plain ones
    .replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/[‐-―]/g, '-')
    .toLowerCase()
    .replace(/[^\S\n]+/g, ' ')
    .replace(SPELLED_OUT, (words) => words.split(/[\s,-]+/).map((word) => DIGIT_WORDS[word]).join(''))
    .trim()
}

/**
 * @param context what the text is about: the place's kind and name.
 */
export function findCode(text: string, context = ''): GuardHit | null {
  let rest = normalise(text)
  for (const pattern of HARMLESS) rest = rest.replace(pattern, ' ~ ')
  const about = normalise(context).replace(/\d/g, '').slice(-39)
  for (const [rule, pattern] of RULES) {
    const match = pattern.exec(rest) ?? (about && USES_CONTEXT.test(rule) ? pattern.exec(`${about} ${rest}`) : null)
    if (match) return { found: (match[1] ?? match[0]).trim(), rule }
  }
  return null
}

/** What the person sees under a box whose text was refused. */
export function codeMessage(found: string): string {
  return `This looks like a code: “${found}”. It was not saved. We never store alarm, door, gate, lockbox or Wi-Fi codes, because anyone with the link could read them. Take it out and give the code by phone. If it is not a code, say what the number is, like “meter 4821”.`
}
