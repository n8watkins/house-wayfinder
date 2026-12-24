/**
 * A small HTML template that escapes everything. The share page is plain HTML
 * so it can open on one bar of signal and be kept whole on the phone, and it
 * shares its address with the manager pages, so nothing typed into a property
 * may ever become markup.
 *
 * Values go into text or double-quoted attributes only: never into a script, a
 * style, a comment, or a tag or attribute name.
 */
export class Html {
  constructor(readonly source: string) {}
  toString(): string {
    return this.source
  }
}

type Value = Html | string | number | false | null | undefined | Value[]

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

function render(value: Value): string {
  if (value instanceof Html) return value.source
  if (Array.isArray(value)) return value.map(render).join('')
  if (value === null || value === undefined || value === false) return ''
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Only finite numbers belong in HTML')
    return String(value)
  }
  if (typeof value === 'string') return value.replace(/[&<>"']/g, (c) => ENTITIES[c]!)
  throw new TypeError('Only text, numbers and html`` belong in HTML')
}

export function html(strings: TemplateStringsArray, ...values: Value[]): Html {
  let out = strings[0]!
  values.forEach((value, i) => {
    out += render(value) + strings[i + 1]!
  })
  return new Html(out)
}

/** Markup we wrote ourselves: the page's own script, style and icons. Never anything a person typed. */
export function trusted(source: string): Html {
  return new Html(source)
}

/** A phone link holds digits and a leading plus, whatever was typed. */
export function telHref(phone: string): string {
  const [number, extension] = phone.split(/\s*(?:x|ext\.?)\s*/i)
  const digits = (number ?? '').replace(/\D/g, '')
  return `tel:${phone.trim().startsWith('+') ? '+' : ''}${digits}${extension ? `,${extension.replace(/\D/g, '')}` : ''}`
}
