/**
 * The artist's OWN groups, for the Topic-channel rule (owner go, Dec 8
 * 2026: "It must still be the right artist's music"). Joe Henderson's
 * Blue Note records play on YouTube from "Joe Henderson Quintet -
 * Topic", which the name rule (../play/officialVideo isTrustedUploader)
 * never trusted, so he was skipped "no playable song".
 *
 * A group counts only when BOTH hold:
 *   1. MusicBrainz ("member of band") or Discogs (the artist's groups)
 *      says the artist belongs to it — evidence, never a guess from the
 *      channel name, so a tribute act named after them never counts;
 *   2. it is named after them ALONE: one of their names sits in the
 *      group's name as whole words, with no second act joined in — so a
 *      band they played in as a sideman (McCoy Tyner Quartet), a duo
 *      (Daryl Hall & John Oates) or a one-word name too short to tell
 *      ("Joe") never counts; "… and His Orchestra" still does.
 * The song itself still has to pass the record-level identity bar on
 * the artist's own Discogs records; this only widens which uploader of
 * those records may play.
 *
 * Relative imports only: bundled into the Netlify background function.
 */
import { normalizeName } from '../play/titleVariants'

export interface MbArtistRelation {
  type?: string
  direction?: string
  artist?: { name?: string }
}

/** Groups MusicBrainz says the artist is a member OF (not members of the artist). */
export function mbBandNames(relations: readonly MbArtistRelation[]): string[] {
  return relations.flatMap((relation) =>
    relation.type === 'member of band' && relation.direction === 'forward' && relation.artist?.name
      ? [relation.artist.name]
      : [],
  )
}

/** "Joe Henderson Trio (2)" → "Joe Henderson Trio": Discogs numbers namesakes. */
const DISAMBIGUATION = /\s*\(\d+\)$/
const LEADING_THE = /^the\s+/i
/** Words that join a SECOND act into a group's name ("Daryl Hall & John Oates"). */
const CONNECTORS = new Set(['and', 'with', 'feat', 'featuring', 'ft', 'vs', 'versus', 'meets', 'y', 'e', 'et', 'und', 'en', 'og', 'och'])
/** "… and His Orchestra", "… y Su Orquesta": the artist's own band, not a second act. */
const POSSESSIVES = new Set(['his', 'her', 'their', 'su', 'sus', 'son', 'sa', 'ses', 'seu', 'sua', 'seine', 'ihr'])
/** A one-word name shorter than this names too many things to name a group by. */
const MIN_ONE_WORD_LETTERS = 4

/** Whole words, lowercased, accents off; "&" and "+" read as "and". */
function wordsOf(value: string): string[] {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[&+]/g, ' and ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '')
}

/** Where the name's words start inside the group's words, or -1. */
function runStart(group: readonly string[], name: readonly string[]): number {
  for (let start = 0; start + name.length <= group.length; start++) {
    if (name.every((word, i) => group[start + i] === word)) return start
  }
  return -1
}

/** A connector outside the artist's name that is not "and His …" brings in a second act. */
function namesAnotherAct(rest: readonly string[]): boolean {
  return rest.some((word, i) => CONNECTORS.has(word) && !POSSESSIVES.has(rest[i + 1] ?? ''))
}

function isStrongName(words: readonly string[]): boolean {
  return words.length >= 2 || (words[0] ?? '').length >= MIN_ONE_WORD_LETTERS
}

/** The group is named after this name alone, and is more than the name. */
function namedAfter(group: readonly string[], name: readonly string[]): boolean {
  if (!isStrongName(name) || group.length <= name.length) return false
  const start = runStart(group, name)
  if (start < 0) return false
  return !namesAnotherAct([...group.slice(0, start), ...group.slice(start + name.length)])
}

/**
 * Normalized keys ("joehendersonquintet", with and without a leading
 * "the") of the given groups that are named after the artist. `names`
 * are the artist's canonical and typed MusicBrainz names only (untyped
 * aliases can be bot junk, owner ruling Aug 8). A group that is only
 * the artist's own name adds nothing: the name rule already covers it.
 */
export function ownEnsembleKeys(groups: readonly string[], names: readonly string[]): Set<string> {
  const nameWords = names.map(wordsOf).filter((words) => words.length > 0)
  const keys = new Set<string>()
  for (const group of groups) {
    const bare = group.replace(DISAMBIGUATION, '').replace(LEADING_THE, '').trim()
    const words = wordsOf(bare)
    const key = normalizeName(bare)
    if (!key || !nameWords.some((name) => namedAfter(words, name))) continue
    keys.add(key)
    keys.add(`the${key}`)
  }
  return keys
}
