/**
 * A country as the weekly email's visual version shows it: its flag and
 * its name in English. Cloudflare names countries by their two-letter
 * code, which is what the plain summary prints; the flag is that code
 * written in the letters every flag emoji is made of, so nothing is
 * looked up or loaded from anywhere. Pure.
 */
import { UNKNOWN_COUNTRY, UNREADABLE } from './summary'

export interface CountryLabel {
  /** The flag emoji, or "" when the name is not a country's code. */
  flag: string
  name: string
}

const CODE_SHAPE = /^[A-Z]{2}$/
/** The first of the 26 "regional indicator" letters; a flag is two of them. */
const FLAG_LETTER_A = 0x1f1e6
const LETTER_A = 'A'.charCodeAt(0)

/** A Map, not an object: an object would also answer to "constructor" and its like. */
const STAND_INS: ReadonlyMap<string, string> = new Map([
  [UNKNOWN_COUNTRY, 'Unknown'],
  [UNREADABLE, 'Unreadable name'],
])

function regionNames(): Intl.DisplayNames | null {
  try {
    // "none": a code nothing is known by gives undefined, not the code back. (A few
    // codes that are not countries do have names — "ZZ" is "Unknown Region" — and
    // would get a pair of letters for a flag; Cloudflare does not send those.)
    return new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
  } catch {
    return null
  }
}

const names = regionNames()

function nameOf(code: string): string | undefined {
  try {
    return names?.of(code)
  } catch {
    return undefined
  }
}

const flagOf = (code: string): string =>
  String.fromCodePoint(
    ...[...code].map((letter) => FLAG_LETTER_A + letter.charCodeAt(0) - LETTER_A),
  )

export function countryLabel(name: string): CountryLabel {
  const standIn = STAND_INS.get(name)
  if (standIn) return { flag: '', name: standIn }
  const full = CODE_SHAPE.test(name) ? nameOf(name) : undefined
  return full ? { flag: flagOf(name), name: full } : { flag: '', name }
}
