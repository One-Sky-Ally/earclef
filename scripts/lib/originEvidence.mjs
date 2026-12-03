/**
 * The origin crosswalk's two judgments, pure (owner, Dec 2 2026: "clean
 * up the artists filed under the wrong country, like Scorpions and Van
 * Halen under Paraguay"). Used by scripts/audit-gapfill-crosswalk-local.mjs
 * and scripts/hold-origin-foreign-catalog.mjs.
 */

/** Historical polities MB files artists under → the pools that sat inside them. */
export const HISTORICAL_AREAS = {
  SU: ['AM', 'AZ', 'BY', 'EE', 'GE', 'KG', 'KZ', 'LT', 'LV', 'MD', 'RU', 'TJ', 'TM', 'UA', 'UZ'],
  YU: ['BA', 'HR', 'ME', 'MK', 'RS', 'SI', 'XK'],
  CS: ['ME', 'RS', 'XK'],
  XC: ['CZ', 'SK'],
  XG: ['DE'],
}

/**
 * MB's country for an artist against the pool that lists them:
 * unplaced (MB has none), local-dedup-miss (same country),
 * historical-area (a polity the pool sat inside — no contradiction),
 * foreign-catalog (another country).
 */
export function classifyCrosswalk(mbCountry, pool) {
  if (!mbCountry) return 'unplaced'
  if (mbCountry === pool) return 'local-dedup-miss'
  if ((HISTORICAL_AREAS[mbCountry] ?? []).includes(pool)) return 'historical-area'
  return 'foreign-catalog'
}

/**
 * Evidence on the record that a foreign-catalog entry belongs in its
 * pool after all, or null when there is none:
 *   - MB also files the same Discogs page in the pool country;
 *   - the entry came from the Wikidata pass, admitted on its own country
 *     evidence (the Discogs page MB links may be a namesake's);
 *   - MB's begin area (born or formed) is in the pool country — an
 *     emigrant who made music there first is no misfile.
 *   - a hand-read case (data/origin-hold-keeps.json): the Discogs
 *     profile places them there, or the record needs the owner.
 * `rows` are every crosswalk row for the entry; `handKept` the case keys
 * (CC|dg|ID) of the hand-read file.
 */
export function keptOnEvidence(entry, rows, handKept = new Set()) {
  if (rows.length && handKept.has(`${rows[0].pool}|dg|${rows[0].discogsArtistId}`)) return 'hand-read'
  if (rows.some((row) => row.class === 'local-dedup-miss')) return 'musicbrainz-also-files-it-here'
  if (entry.source === 'wikidata') return 'wikidata-sourced'
  if (rows.some((row) => row.mbBeginAreaCountry && row.poolMbArea && row.mbBeginAreaCountry === row.poolMbArea)) {
    return 'born-or-formed-here'
  }
  return null
}
