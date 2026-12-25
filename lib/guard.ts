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
 * "call 555-0148") are blanked out first. Rules then look for codes in what is
 * left, and a number of four digits or more that nothing explains is refused
 * too. tests/unit/guard.test.ts holds the phrases it must refuse and the ones
 * it must allow: add every miss or false alarm there.
 */
export interface GuardHit {
  /** The part that looks like a code, to show back to the person typing. */
  found: string
  rule: string
}

/** What `about` says for a home's own name, where a bare number can be the house number. */
export const HOME_NAME = 'home name'
/** And for the answer to "Which door is it?" */
export const FRONT_DOOR = 'front door'

const DIGIT_WORDS: Record<string, string> = {
  zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4',
  five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  twenty: '2', thirty: '3', forty: '4', fifty: '5', sixty: '6', seventy: '7', eighty: '8', ninety: '9',
}
const DIGIT_WORD = `(?:${Object.keys(DIGIT_WORDS).join('|')})`
/** "four eight two one", "forty-eight twenty-one" */
const SPELLED_OUT = new RegExp(`\\b${DIGIT_WORD}(?:[\\s,-]+${DIGIT_WORD}){2,}\\b`, 'g')

const CODE_WORD = String.raw`\b(?:pass ?(?:codes?|words?|phrases?)|\w*codes?|combo\w*|combinations?|pins?|pwd|pw)\b`
const PASSWORD_WORD = String.raw`\b(?:pass ?(?:code|word|phrase)|(?:safe|code|secret|magic) ?word|pwd|pw|pass(?= ?[:=])|(?:wi-?fi|network|internet) (?:pass|key))\b`
/** Things a code opens. A "gate valve" is plumbing, and "safe to close" isn't a safe. */
const LOCKED_THING = String.raw`\b(?:alarm|key ?pad|key ?box|lock ?box(?:es)?|gate(?! valve)|garage|door|padlock|dead ?bolt|locks?|(?<!not |is |it's )safe(?! to| for)|wi-?fi|wireless|ssid|opener|entry|entrance|security|(?:dis)?arm|unlocks?|intercom)\b`
/** Things with a dial, or with three wheels. */
const DIAL_LOCK = String.raw`\b(?:padlock|combo\w*|combinations?|lock ?box|key ?box|(?<!not |is |it's )safe(?! to| for)|locks?)\b`
/** The way a dial is turned. */
const WAY = '(?:left|right|clockwise|counterclockwise|cw|ccw|l|r)'
/** Places that are a lock themselves: any number typed there is suspect. */
const LOCKED_PLACE = /^alarm\b|\b(?:key ?pad|key ?box|lock ?box|padlock|gate(?! valve)|door|locks?|safe|intercom|entry|entrance)\b/
/** 3 to 10 digits, however they are spaced: 4821, 4 8 2 1, 48-21, "4 then 8 then 2" */
const NUMBER = String.raw`\d(?:(?:[ ,.\-]{0,2}|,? then )\d){2,9}`
/** 4 to 8 digits written as one, one by one, in pairs or in threes. */
const NUMBER_4_TO_8 = String.raw`(?<![\w-])(?:\d{4,8}|\d(?:[ .\-]\d){3,7}|\d\d(?:[ .\-]\d\d){1,3}|\d{3}[ .\-]\d{3})(?![\w-])`
/** Four digits or more in a row. A year is left alone. */
const LONG_NUMBER = /(?<![\w.,/$-])((?!(?:19[5-9]|20[0-3])\d\b)\d{4,8})(?![\w/-])/
const ANY_LONG_NUMBER = new RegExp(`(${NUMBER_4_TO_8})`)
/** Four digits or more with gaps between them: "4-8-2-1", "48 21", "4, 8, 2, 1" */
const SPACED_NUMBER = /(?<![\w.,/$-]|\d[ ,.-]{1,2})(?:\d(?:(?:, ?|[ .-])\d){3,7}|\d\d[ -]\d\d)(?![\w/-]|[ ,.]{1,2}\d)/g
/** After "password is": words that start an explanation, not a password. */
const NOT_A_PASSWORD = String.raw`(?!(?:ask|call|text|on|in|with|from|written|not|by|the|posted|kept|available|(?:un)?changed?|never|always|taped|printed|under|at|behind|inside|same|held|given|gives|sent|unknown|different|needed|required|private|secret|first|your|a|an|and|or|to|for|will|is|was|please|see|locked|no|none|here|there|today|tomorrow|now|yet|again|later|soon|only|too|either|card|sticker|protected|reset|expire[ds]|works|manager|by|via)\b)`

/** Numbers that say what they are. */
const HARMLESS: RegExp[] = [
  // Phone numbers: 512-555-0148, 555-0148, call 5125550148, dial 911
  /(?:\+?1[ .-]?)?\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/g,
  /(?<![\d-])\d{3}[ .-]\d{4}(?![\d-])/g,
  /\b(?:call|text|phone|tel|ring|dial)\b[^\d\n]{0,20}(?:\+?1?\d{10}|[89]11)\b/g,
  // Codes that open nothing: error code 4821, paint code, zip code, "it shows code 126"
  /\b(?:zip|postal|error|fault|trouble|paint|colou?r|part|product|qr|bar) ?codes?\b(?: is|:)?(?: [a-z]*\d[\w-]*)?|\barea codes? \d{3}\b/g,
  /\b(?:building|electrical|plumbing|fire) codes? (?:19|20)\d\d\b|\b(?:shows?|displays?|flash(?:es)?|blinks?|reads?|says?)(?: the| a)? codes? [a-z]?\d{1,3}\b/g,
  // Named numbers: breaker 14, meter 0045123, model HX4821, filter size 16 25 1. "Gate by the meter: 4821" is the gate's,
  // and a number on a line of its own belongs to the line before only if that ends in "meter number".
  new RegExp(
    String.raw`\b(?:breakers?|circuits?|meter|model|serial|s\/n|filter|tag|part|page|photo|step|figure|item|sku|permit|policy|account|route|highway|hwy|version|size)` +
      String.raw`(?:(?: (?:no\.?|number|id|reads?))+\n?)?(?:(?<!(?:${CODE_WORD}|\b(?:gate|door|\w*lock(?:ed|box)?|key ?(?:pad|box))\b)[^\d.!?]{0,60})(?: is\b|:))?[ #]*(?:[a-z]{0,6}-)?[a-z]{0,6}\d[\w-]*(?:(?: |,| and| or| to| &| x|-)+\d+\b)*`,
    'g'
  ),
  // The number comes straight after these: unit 1204, room 204, key 1042, house number 1420, marked 1420, job 20418
  /\b(?<!\b(?:upstairs|downstairs|upper|lower|front|back|rear|guest|rental|basement|attic) )(?:unit|suite|apartment|apt|lot|building)(?: (?:no\.?|number))? ?#?[a-z]?\d{1,4}[a-z]?\b(?! ?[#*=])/g,
  /\b(?:rooms?|zones?|floors?|levels?|tanks?|doors?|valves)(?: (?:no\.?|number))? ?#?[a-z]?\d{1,3}[a-z]?\b(?:(?:,| and| or| to| &|-)+ ?\d{1,3}\b)*/g,
  /\b\d{1,2}(?:st|nd|rd|th)\b/g,
  /\b(?<!\b(?:wi-?fi|network|security) )(?:key(?: tag)?|house number|county (?:road|rd)|valve|pole|hydrant|mailbox|hook|space|marked|numbered|labell?ed|stamped|job|invoice|ticket|work order|contract|ext(?:ension)?)(?: (?:no\.?|number|with|as|is))? #?\d{1,8}\b/g,
  // Years: built 1987, installed in 2019, a 1994 addition
  /\b(?:built|since|installed|replaced|dated|made|renovated|remodel(?:l)?ed|added|updated|upgraded|bought|checked|serviced|inspected|circa|from|around|early|late|(?<!\b(?:punch|type|key|put|enter|tap|dial) )in|jan\w*|feb\w*|mar\w*|apr\w*|may|june?|july?|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)(?: in| about| around)? (?:19|20)\d\d\b/g,
  /\b(?:19[5-9]|20[0-3])\d (?:model|build|addition|remodel|renovation|house|home|bungalow|system|wing|panel|furnace|boiler|(?:water )?heater)\b/g,
  /\b(?:to|meets?|per|under|by) (?:the )?(?:19|20)\d\d (?:\w+ )?code\b/g,
  // Dates, times, prices
  /\b\d{1,2}[/.]\d{1,2}[/.](?:\d{4}|\d{2})\b|\b\d{1,2}:\d{2}\b|\b24\/7\b|\$ ?\d[\d,.]*/g,
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?,? (?:19|20)\d\d\b/g,
  // Measurements and counts: 24 inch, 3/4", 200 amp, 10-15 seconds, 2 buttons. "4821" in quotes isn't 4821 inches.
  /\b\d[\d,.]*(?:[ -]?\d+\/\d+)?[ -]?(?:%|°|(?:inch(?:es)?|ft|feet|foot|yards?|yds?|mm|cm|met(?:er|re)s?|miles?|gal(?:lons?)?|lit(?:er|re)s?|psi|btu|rpm|k?w|watts?|volts?|amps?|lbs?|pounds|kg|sq(?:uare)?\.? ?(?:ft|feet)|degrees?|deg)\b)/g,
  /(?<!["'\d])\b\d{1,3}(?:[.,]\d+)?(?:[ -]?\d+\/\d+)?["'](?!\w)/g,
  /(?<![\d.,-])(?:\d{1,3} ?- ?)?\d{1,3}(?:[ -]?\d+\/\d+)?[ -]?(?:m|v|a|times|steps?|stairs?|doors?|buttons?|digits?|minutes?|mins?|seconds?|secs?|hours?|hrs?|days?|am|pm|turns?|paces)\b/g,
]
/** What a number is in one kind of box only, as long as nothing there is about a lock. */
const HARMLESS_ABOUT: [about: RegExp, pattern: RegExp][] = [
  // On an electrical panel, "garage 12-14" and "10 12 14 hall" are lists of breakers. "4-8-2-1" isn't.
  [/^(?!alarm).*\b(?:electrical|panel|breakers?)\b/, /(?<![\d-])(?!\d(?:[ -]\d){3,7}(?![\d-]))\d{1,2}(?:(?: ?[-,/&] ?| )\d{1,2})+(?![\d-])/g],
  // "Which door is it?" "Number 1420, the green door."
  [/^front door$/, /\b(?:house(?: is)?|number|no\.) #?\d{1,5}\b/g],
]

/** What a code is, said without its digits. Read before harmless numbers are blanked out. */
const IN_WORDS: [name: string, pattern: RegExp][] = [
  // "The last four of our phone", "lockbox: first 4 digits of my cell", "my phone number, last four"
  ['last-digits', /\b((?:last|first) (?:[3-6]|three|four|five|six)(?: digits?| numbers?)? (?:of|in|from)\b[^\n.]{0,30}?\b(?:phone|cell|mobile|number|zip)\b)/],
  ['digits-last', /\b(?:phone|cell|mobile|number|zip)[ ,:(-]{1,3}((?:last|first) (?:[3-6]|three|four|five|six)\b)/],
  // "The code is the house number", "same code as the year it was built", "code is all zeros"
  [
    'same-as',
    new RegExp(
      String.raw`${CODE_WORD}(?: is| are|:| =)? ?((?:(?:the|our|my|your|his|her|their|\w+'s|same|as) )*(?:(?:house|street|building|phone) number|address|zip|birth ?(?:day|date|year)|date of birth|anniversary|year|(?:all|three|four|five|six) (?:zero|one|two|three|four|five|sixe|seven|eight|nine)s)\b)`
    ),
  ],
  // "Code for apartment 4821". "Ask Dana for the code to unit 1204" is about the unit.
  ['code-for-number', new RegExp(String.raw`(?:^|[.!?:;\n]) ?(?:the )?(?:\w+ )?${CODE_WORD} (?:for|to) (?:the )?(?:unit|suite|apartment|apt|lot|building) (\d{3,6})(?=\s*(?:[.;\n]|$))`)],
  // "Opens with the house number", "lockbox: house number". "The gate is the house number 1420" tells which gate it is.
  ['house-number', /\b(?:opens? with|use|type|punch|enter|put|same as)(?: in)? ((?:the |our )?(?:house|street) number)\b/],
  ['number-of-the-house', /\b((?:house|street) number) (?:opens|unlocks|turns (?:it|the alarm) off|to get in)\b/],
  [
    'is-house-number',
    /\b(?:(?:key ?pad|key ?box|lock ?box|padlock)(?: is|:)|(?:gate|garage|door|alarm) is) ?((?:the |our |my )?(?:house|street) number)\b(?!(?: is)? ?#?\d)/,
  ],
  // "Lockbox on the gas meter 4821": the number of a meter would be "meter 4821", without "the".
  [
    'box-on-a-thing',
    /\b(?:lock ?box|key ?(?:box|pad|safe)|padlock)\b[^\d.!?]{0,40}?\b(?:the|our|my|a) (?:\w+ ){0,2}?(?:meter|breakers?|circuits?|filter|valve|pole|hydrant|mailbox|hook|space|step)[\s,]+#?(\d{4,8})\b/,
  ],
  ['dial-slashes', new RegExp(String.raw`${DIAL_LOCK}(?: is|:| to)? (\d{1,2}/\d{1,2}/\d{1,2})\b`)],
  // "Password for the alarm company is Rosebud", "safe word: Rosebud", "wifi pass: sunshine"
  ['password', new RegExp(String.raw`${PASSWORD_WORD}(?: (?:for|to|with|at|on)(?: \w+){1,4}?)?(?: (?:is|are)|\s*[:=]| -)\s*"?${NOT_A_PASSWORD}([^\s"]{3,})`)],
  // "Rosebud is the password"
  ['word-then-password', new RegExp(String.raw`\b(?!(?:this|that|what|here|where|which|dana)\b)([a-z]\w{3,}) is (?:the|our|my) ${PASSWORD_WORD}(?=\s*(?:[.,;\n]|$))`)],
  // "They ask for the password. It is Rosebud."
  ['password-after', new RegExp(String.raw`${PASSWORD_WORD}[^\n"]{0,12}[.,;] (?:it is|it's|that is|that's) "?${NOT_A_PASSWORD}([^\s"]{3,})`)],
  // "Password Rosebud", "alarm password Rosebud", "wifi Juniper, password sunshine", "the code word Rosebud", "verbal code is Rosebud"
  [
    'password-last',
    new RegExp(
      String.raw`(?:\b(?:alarm|adt|wi-?fi|internet|network|guest|verbal|spoken|security|monitoring)\b[^\n.]{0,25}?\b(?:pass(?: ?(?:word|code))?|pw|key)` +
        String.raw`|(?:^|[.;\n] ?)(?:the |our )?pass ?(?:word|code)|\b(?:safe|code|secret|magic) ?word|\bverbal code(?: is|:)?|\bwi-?fi code),? "?` +
        String.raw`${NOT_A_PASSWORD}([^\s".,;]{3,})"?(?=\s*(?:[.,;\n]|$))`
    ),
  ],
  // "Wifi: Juniper / sunshine"
  ['wifi-pair', /\bwi-?fi(?: name| network)?: ?[\w-]+ ?\/ ?(\w{4,})/],
]

const RULES: [name: string, pattern: RegExp][] = [
  ['code-then-number', new RegExp(`${CODE_WORD}[^\\d]{0,40}?(${NUMBER})`)],
  ['number-then-code', new RegExp(`(${NUMBER})[^\\d]{0,30}?${CODE_WORD}`)],
  ['mixed-code', new RegExp(String.raw`(?:${CODE_WORD}|wi-?fi|ssid|network)(?:[^]{0,40}?(?:[/,:\n]| -))?(?: (?:is|are))?\s*[:=]?\s*"?((?=[a-z\-]*\d)(?=\d*[a-z])[a-z\d!@$%&*_\-]{4,})`)],
  ['keypad-symbol', /(\d{3,8} ?[#*]|(?<!\w)\*\d{3,8}|\d{4,8}(?:,| then| and| followed by| plus)* (?:the )?(?:pound|hash|star|asterisk)\b)/],
  ['typed-number', new RegExp(String.raw`\b(?:enter|punch|type|key in|dial|input|press|push|hit|tap)\b(?: \w+){0,3}?[ :,"]*(?:[*#]|star|pound)?[ ,]*(?:then )?(${NUMBER})`)],
  ['used-number', new RegExp(String.raw`\b(?:use|try|with|takes?)\b "?(${NUMBER_4_TO_8})`)],
  // Locks with buttons that go down two at a time: "press 1 and 3 together, then 5", "hold 2 and 4, then 1"
  ['pressed-together', /(?<!\b(?:flip|off|on) )\b(\d(?: ?(?:and|&|\+|-) ?\d)+ (?:together|at the same time|at once)[^\n\d]{0,20}?\d)/],
  ['pressed-then', /\b(?:buttons?|hold|press|push) (\d(?: ?(?:and|&|\+) ?\d)+[^\n\d]{0,20}?\bthen (?:press |push )?\d)\b/],
  ['number-opens', new RegExp(String.raw`(?<!\d)(${NUMBER})[^\d.!?]{0,20}?\b(?:opens?|unlocks?|(?:gets?|lets?) (?:you|them|us|me) in|to get in|turns? it off)\b`)],
  ['place-then-number', new RegExp(`${LOCKED_THING}[^\\d]{0,40}?(${NUMBER_4_TO_8})`)],
  ['number-then-place', new RegExp(`(${NUMBER_4_TO_8})[^\\d]{0,40}?${LOCKED_THING}`)],
  ['dial', new RegExp(String.raw`(?:${DIAL_LOCK}|${CODE_WORD}|\bgate\b(?! valve))[^\n]{0,40}?(?<!\d)(\d{1,2}(?:\s*[-, ]\s*\d{1,2}){2})(?!\d)`)],
  ['three-digits', new RegExp(String.raw`${DIAL_LOCK}[^\d.!?]{0,25}(\d{3})(?!\d)`)],
  // "Right 42, left 10, right 33", and the other way round, where "2 left, 1 right, 3 left" can also be doors
  ['left-right', new RegExp(String.raw`((?:\b${WAY}\W*(?:to )?\d{1,2}\b\W*(?:then |and )?){3})`)],
  ['number-left-right', new RegExp(String.raw`((?:\b\d\d\W*(?:to the )?${WAY}\b\W*(?:then |and )?){3})`)],
  ['dial-left-right', new RegExp(String.raw`(?:${DIAL_LOCK}|${CODE_WORD})[^\d\n]{0,40}((?:\b\d{1,2}\W*(?:to the )?${WAY}\b\W*(?:then |and )?){3})`)],
]

/** Codes made of letters show only by their capitals: "Lockbox code is HOME", "Lockbox: SOLD", "if they call, say Porchlight". */
const CAPITALS = [
  /\b(?:[Cc]ode|[Cc]ombo|[Cc]ombination)(?: is|:| =)? "?([A-Z]{3,8})\b/,
  /\b(?:[Ll]ock ?box|[Kk]ey ?box|[Pp]adlock)(?: is|:| =) "?([A-Z]{3,8})"?(?=\s*(?:[.,;\n]|$))/,
  /\b[Ss]ay (?:"(?=\w+")|(?=\w+(?:[.,;\n]|$)))([A-Z]\w{3,})/,
]
const IS_A_PASSWORD = new RegExp(`^${NOT_A_PASSWORD}`)

/** One way to write everything, with its capitals. */
function tidy(text: string): string {
  return text
    .normalize('NFKC') // full-width digits become plain ones
    .replace(/[\u200b-\u200f\u2060\ufeff\u00ad\ufe0f\u20e3]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―]/g, '-')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[ \n]*/g, '\n')
    .trim()
}

function lower(tidied: string): string {
  return tidied
    .toLowerCase()
    .replace(SPELLED_OUT, (words) => words.split(/[\s,-]+/).map((word) => DIGIT_WORDS[word]).join(''))
    // Sets a number apart from what it is glued to: "doorcode4821", "garage-4821", "side gate -4821", "4821-off".
    .replace(/(code|pin|combo|gate|door|lock|box|pad|garage|alarm|shed|\b(?:front|back|side|off|arm|disarm))-?(?=\d{3})/g, '$1 ')
    .replace(/(^|[\s:,;(])-(?=\d{4,8}\b)/g, '$1')
    .replace(/(?<![\w-])(\d{4,8})-(?=\s|$|(?:front|back|side|garage|gate|door|shed|lock|key|off|arm|disarm|alarm)\b)/g, '$1 ')
}

/** The text without the numbers that say what they are. */
function unexplained(text: string, about: string): string {
  let rest = text
  for (const pattern of HARMLESS) rest = rest.replace(pattern, ' ~ ')
  if (/lock|code|combo|key ?pad/.test(rest)) return rest
  for (const [box, pattern] of HARMLESS_ABOUT) if (box.test(about)) rest = rest.replace(pattern, ' ~ ')
  return rest
}

/** Digits with gaps between them that aren't a list or a range: those count up, like "1, 3, 5, 7" and "12-14". */
function spacedCode(text: string): string | undefined {
  return text.match(SPACED_NUMBER)?.find((found) => {
    const numbers = (found.match(/\d+/g) ?? []).map(Number)
    const countsUp = numbers.every((number, i) => i === 0 || number > numbers[i - 1]!)
    return !countsUp || /^\d\d |^\d[.-]/.test(found)
  })
}

function firstMatch(rules: [name: string, pattern: RegExp][], text: string): GuardHit | null {
  for (const [rule, pattern] of rules) {
    const match = pattern.exec(text)
    if (match) return { found: (match[1] ?? match[0]).trim(), rule }
  }
  return null
}

/**
 * @param about what the text is about: HOME_NAME, FRONT_DOOR, or `aboutPlace()`.
 */
export function findCode(text: string, about = ''): GuardHit | null {
  const tidied = tidy(text)
  const typed = lower(tidied)
  const place = lower(tidy(about)).replace(/\d/g, '')
  const rest = unexplained(typed, place)
  const hit = firstMatch(IN_WORDS, typed) ?? firstMatch(RULES, `${place}: ${rest}`)
  if (hit) return hit

  const isBare = !/[a-z~]/.test(rest)
  const number = isBare || LOCKED_PLACE.test(place) ? ANY_LONG_NUMBER : LONG_NUMBER
  const found = isBare || about !== HOME_NAME ? (number.exec(rest)?.[1] ?? spacedCode(rest)) : undefined
  if (found) return { found, rule: 'unexplained-number' }

  for (const pattern of CAPITALS) {
    const word = pattern.exec(tidied)?.[1]
    if (word && IS_A_PASSWORD.test(word.toLowerCase())) return { found: word, rule: 'capitals' }
  }
  return null
}

/**
 * What can still be saved of a text that was refused: its sentences, except the
 * ones with a number that nothing explains. That number is likely the code, and
 * "It is 4821." says so only together with the sentence next to it. When no
 * sentence is left, the words before the first number are, but not the word
 * that ends in it: "Sunflower2024" is a password without its year, too.
 */
export function withoutCode(text: string, about = ''): string {
  const place = lower(tidy(about))
  let kept = ''
  for (const sentence of text.match(/[^.!?\n]+[.!?\n]*\s*/g) ?? []) {
    if (!/\d/.test(unexplained(lower(tidy(sentence)), place)) && !findCode(kept + sentence, about)) kept += sentence
  }
  const [start = ''] = tidy(text).split(/\S*\d/)
  return kept.trim() || (start !== tidy(text) && !findCode(start, about) ? start.replace(/[\s,;:("#*-]+$/, '') : '')
}

/** What the person sees under a box whose text was refused. */
export function codeMessage(found: string): string {
  return `This looks like a code: “${found}”. It was not saved. We never store alarm, door, gate, lockbox or Wi-Fi codes, because anyone with the link could read them. Take it out and give the code by phone. If it is not a code, say what the number is: “meter 1042”, “house number 1042”, “model 1042”.`
}
