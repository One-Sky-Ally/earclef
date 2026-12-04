/**
 * ORIGIN HOLD — FOREIGN-CATALOG ENTRIES WITH NO RULING (owner, Sep 28,
 * 2026): "under my origin rule, move them to a held list until there's
 * evidence they performed or were based there. Nothing gets deleted."
 *
 * WHO. The Aug 25 crosswalk audit (data/gapfill-crosswalk-report.json)
 * linked gap-fill entries to MusicBrainz BY ID — MB's own Discogs url
 * relation, no name matching — and classed 801 as `foreign-catalog`:
 * MusicBrainz files the artist's area in a different country from the
 * pool that lists them (Nigeria 70 in Ghana, Lionel Richie in Paraguay).
 * The audit was report-only. This moves the ones nothing has ruled on:
 * an entry stays in its pool when ANY of these says someone decided —
 *   - its case key (CC|dg|ID) appears in the ruling files (pattern
 *     ruling overrides and report, the held-ruling re-run report);
 *   - it carries a presence edge, a keep-note, drift retention or a
 *     reinstatement (all written onto entries by owner rulings).
 * Re-derived from the files on every run (standing lesson 8), never
 * from a count remembered elsewhere.
 *
 * WHAT A MOVE IS. The entry leaves lib/explore/extra-artists.json and is
 * stored WHOLE in data/origin-held.json with the MB evidence beside it.
 * Its play link in extra-play.json is untouched (keyed by Discogs id,
 * shared with any other pool the artist legitimately appears in).
 * scripts/build-extra-artists.mjs reads the held file (via
 * scripts/lib/originHeld.mjs) so a sweep cannot re-append a held artist.
 *
 * PUTTING ONE BACK. When evidence arrives that the artist performed or
 * was based in the pool country, `--release CC|dg|ID` returns the stored
 * record to its pool unchanged and records the release (with the reason
 * given after `--because`). Nothing here decides that evidence.
 *
 * Idempotent: a case already on record is kept, not re-moved.
 *
 * DEC 2, 2026 ROUND (owner: "Yes, clean up the artists filed under the
 * wrong country, like Scorpions and Van Halen under Paraguay"). The
 * evidence is re-derived over the CURRENT pool from the local dump
 * (scripts/audit-gapfill-crosswalk-local.mjs → --crosswalk
 * data/gapfill-crosswalk-local-report.json), which also resolves city
 * areas ("Denver" → US) that the Aug 25 API pass left unplaced, and
 * covers the entries added since. Two changes to who stays:
 *   - `reinstatedBy: dedup-rule-v3` no longer counts as a ruling. It was
 *     the Aug 9 rule's automatic verdict (no shared release title →
 *     "collision, keep"), never a decision about origin — it is how
 *     Scorpions and Van Halen stayed in Paraguay.
 *   - An entry stays in its pool, listed under `keptOnEvidence` for the
 *     owner, when the evidence itself points the other way: MB also files
 *     the same Discogs page in the pool country; the entry came from the
 *     Wikidata pass (admitted on its own country evidence — the Discogs
 *     page MB links may be a namesake's); or MB's begin area (born or
 *     formed) is in the pool country — an emigrant like Thanh Thúy, who
 *     recorded in Saigon before settling in California, is no misfile;
 *     or a hand-read case in data/origin-hold-keeps.json (the Discogs
 *     profile places them there: Lord Creator, born in San Fernando).
 * Soviet / Yugoslav / Czechoslovak / East German areas are never
 * "another country" for a pool inside them (class historical-area).
 *
 * The local report is the default evidence since Dec 2; `--crosswalk
 * data/gapfill-crosswalk-report.json` reads the Aug 25 API report (its
 * rows carry no begin area, so the born-or-formed check cannot apply).
 *   node scripts/hold-origin-foreign-catalog.mjs            # dry run
 *   node scripts/hold-origin-foreign-catalog.mjs --write
 *   node scripts/hold-origin-foreign-catalog.mjs --release GH|dg|639889 --because "…" --write
 *   node scripts/hold-origin-foreign-catalog.mjs --hold BJ|dg|4309888 --because "…" --write
 *
 * HAND-CHECKED HOLD (owner go, Dec 4 2026, the Dahomey / Upper Volta
 * sweep). `--hold CC|dg|ID` holds one entry on a hand-check's evidence
 * that the artist is from elsewhere and the local record is a pressing
 * (a Discogs profile "Togolese band"), where MusicBrainz has no record
 * to supply that evidence. Same move, same file, same `--release` back.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { byDatedThenPressed } from './lib/gapFillMerge.mjs'
import { keptOnEvidence } from './lib/originEvidence.mjs'

const POOL_PATH = 'lib/explore/extra-artists.json'
const HELD_PATH = 'data/origin-held.json'
const KEEPS_PATH = 'data/origin-hold-keeps.json'
const RULING_FILES = [
  'data/pattern-ruling-overrides.json',
  'data/pattern-ruling-report.json',
  'data/held-ruling-rerun-report.json',
]

const RULED_ON = '2026-09-28'
const RULING =
  'Owner, Sep 28 2026: the gap-fill entries MusicBrainz files in another country (crosswalk audit, class ' +
  'foreign-catalog) with no ruling are moved to this held list under the origin rule, until there is evidence ' +
  'they performed or were based in the pool country. Nothing gets deleted: each record is stored whole.'
const LATER_RULINGS = [
  {
    ruledOn: '2026-12-02',
    ruling:
      'Owner, Dec 2 2026: "Yes, clean up the artists filed under the wrong country, like Scorpions and Van Halen ' +
      'under Paraguay." Re-derived over the current pool from the local MusicBrainz dump (city areas resolved); an ' +
      'automatic dedup-rule-v3 reinstatement no longer keeps an entry; entries the evidence itself places in the pool ' +
      'country (MB begin area there, MB also filing it there, or admitted by the Wikidata pass) stay and are listed ' +
      'under keptOnEvidence.',
  },
]

const argv = process.argv.slice(2)
const WRITE = argv.includes('--write')
const releaseAt = argv.indexOf('--release')
const RELEASE = releaseAt === -1 ? null : argv[releaseAt + 1]
const holdAt = argv.indexOf('--hold')
const HOLD_ONE = holdAt === -1 ? null : argv[holdAt + 1]
const becauseAt = argv.indexOf('--because')
const BECAUSE = becauseAt === -1 ? null : argv[becauseAt + 1]
const crosswalkAt = argv.indexOf('--crosswalk')
const CROSSWALK_PATH = crosswalkAt === -1 ? 'data/gapfill-crosswalk-local-report.json' : argv[crosswalkAt + 1]
const TODAY = new Date().toISOString().slice(0, 10)

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const caseKey = (code, id) => `${code}|dg|${id}`

function loadHeld() {
  return existsSync(HELD_PATH)
    ? readJson(HELD_PATH)
    : { generatedAt: null, ruledOn: RULED_ON, ruling: RULING, cases: [], released: [] }
}

/**
 * Why an entry counts as already decided, or null when nothing has. A
 * `reinstatedBy` flag is NOT a ruling (owner, Dec 2 2026): dedup-rule-v3
 * wrote it automatically on every candidate it could not corroborate.
 */
function ruledBasis(entry, key, rulingText) {
  // The whole id: PY|dg|635 is not ruled because a file names PY|dg|63552.
  if (new RegExp(`${key.replace(/[|]/g, '\\|')}(?!\\d)`).test(rulingText)) return 'ruling-files'
  if (entry.presence) return 'presence'
  if (entry.note) return 'note'
  if (entry.retainedFrom) return 'retained'
  return null
}

const mbEvidence = (rows) =>
  rows.map((row) => ({
    mbid: row.mbid,
    mbName: row.mbName,
    mbArea: row.mbArea,
    mbAreaCountry: row.mbAreaCountry,
    mbBeginArea: row.mbBeginArea,
    ...(row.mbBeginAreaCountry !== undefined ? { mbBeginAreaCountry: row.mbBeginAreaCountry } : {}),
    mbDisambiguation: row.mbDisambiguation,
  }))

function hold() {
  const crosswalk = readJson(CROSSWALK_PATH)
  const pool = readJson(POOL_PATH)
  const held = loadHeld()
  const rulingText = RULING_FILES.filter(existsSync)
    .map((path) => readFileSync(path, 'utf8'))
    .join('\n')
  const onRecord = new Set(held.cases.map((item) => item.caseKey))
  const handKept = new Set(existsSync(KEEPS_PATH) ? readJson(KEEPS_PATH).cases.map((item) => item.caseKey) : [])
  const released = new Set((held.released ?? []).map((item) => item.caseKey))

  const countries = { ...pool.countries }
  const moved = []
  const kept = []
  const stats = { foreignCatalogRows: 0, entries: 0, alreadyHeld: 0, notInPool: 0, released: 0, ruled: {}, keptOnEvidence: {} }
  // Every row per pool + Discogs id: a few Discogs pages link two MB
  // artists (African Fiesta National / Orchestre Afrisa International),
  // and a row filing the page in the pool country is evidence too.
  const rowsByKey = new Map()
  for (const leak of crosswalk.leaks) {
    const key = caseKey(leak.pool, leak.discogsArtistId)
    rowsByKey.set(key, [...(rowsByKey.get(key) ?? []), leak])
  }
  for (const [key, rows] of rowsByKey) {
    const foreign = rows.filter((row) => row.class === 'foreign-catalog')
    if (foreign.length === 0) continue
    stats.foreignCatalogRows += foreign.length
    const leak = foreign[0]
    stats.entries++
    if (onRecord.has(key)) {
      stats.alreadyHeld++
      continue
    }
    // A released case came back on evidence — never re-hold it here.
    if (released.has(key)) {
      stats.released++
      continue
    }
    const list = countries[leak.pool] ?? []
    const entry = list.find(
      (artist) => String(artist.discogsArtistId) === String(leak.discogsArtistId),
    )
    if (!entry) {
      stats.notInPool++
      continue
    }
    const basis = ruledBasis(entry, key, rulingText)
    if (basis) {
      stats.ruled[basis] = (stats.ruled[basis] ?? 0) + 1
      continue
    }
    const why = keptOnEvidence(entry, rows, handKept)
    if (why) {
      stats.keptOnEvidence[why] = (stats.keptOnEvidence[why] ?? 0) + 1
      kept.push({ caseKey: key, country: leak.pool, name: entry.name, why, musicbrainz: mbEvidence(rows) })
      continue
    }
    countries[leak.pool] = list.filter((artist) => artist !== entry)
    moved.push({
      caseKey: key,
      country: leak.pool,
      name: entry.name,
      discogsArtistId: entry.discogsArtistId,
      reason: entry.reinstatedBy ? 'foreign-catalog-auto-reinstated' : 'foreign-catalog-unruled',
      ruledOn: LATER_RULINGS.at(-1).ruledOn,
      heldOn: TODAY,
      evidence: {
        source: CROSSWALK_PATH,
        method: crosswalk.method,
        musicbrainz: mbEvidence(foreign),
      },
      edgeNeeded: 'performed or based in the pool country',
      movedRecord: entry,
    })
  }

  const byCountry = {}
  for (const item of moved) byCountry[item.country] = (byCountry[item.country] ?? 0) + 1
  console.log(
    `foreign-catalog ${stats.foreignCatalogRows} rows = ${stats.entries} entries: already held ${stats.alreadyHeld}, released ${stats.released}, ` +
      `no longer in pool ${stats.notInPool}, ruled ${JSON.stringify(stats.ruled)}, kept on evidence ${JSON.stringify(stats.keptOnEvidence)}, TO MOVE ${moved.length}`,
  )
  console.log(`by pool: ${JSON.stringify(Object.entries(byCountry).sort((a, b) => b[1] - a[1]))}`)

  if (!WRITE) {
    console.log('dry run — nothing written (add --write)')
    return
  }
  if (moved.length === 0 && JSON.stringify(kept) === JSON.stringify(held.keptOnEvidence ?? [])) {
    console.log('nothing to move and the kept list is unchanged — nothing written')
    return
  }
  const before = Object.values(pool.countries).reduce((n, list) => n + list.length, 0)
  const after = Object.values(countries).reduce((n, list) => n + list.length, 0)
  // Nothing is deleted: every entry that left the pool is in the held file.
  if (before - after !== moved.length) {
    throw new Error(`pool shrank by ${before - after} but ${moved.length} were moved — nothing written`)
  }
  const laterRulings = [
    ...(held.laterRulings ?? []),
    ...LATER_RULINGS.filter((ruling) => !(held.laterRulings ?? []).some((known) => known.ruledOn === ruling.ruledOn)),
  ]
  writeFileSync(POOL_PATH, `${JSON.stringify({ ...pool, countries }, null, 2)}\n`)
  writeFileSync(
    HELD_PATH,
    `${JSON.stringify(
      {
        generatedAt: TODAY,
        ruledOn: RULED_ON,
        ruling: RULING,
        laterRulings,
        cases: [...held.cases, ...moved],
        released: held.released ?? [],
        // Re-derived on every run: flagged by the crosswalk, kept on evidence.
        keptOnEvidence: kept,
      },
      null,
      1,
    )}\n`,
  )
  console.log(`→ ${POOL_PATH}: ${before} → ${after}\n→ ${HELD_PATH}: ${held.cases.length + moved.length} held, ${kept.length} kept on evidence`)
}

function release(key) {
  if (!BECAUSE) throw new Error('--release needs --because "<the evidence>"')
  const held = loadHeld()
  const item = held.cases.find((entry) => entry.caseKey === key)
  if (!item) throw new Error(`${key} is not on the held list`)
  const pool = readJson(POOL_PATH)
  const list = pool.countries[item.country] ?? []
  if (list.some((artist) => String(artist.discogsArtistId) === String(item.discogsArtistId))) {
    throw new Error(`${key} is already in the ${item.country} pool`)
  }
  console.log(`release ${key} (${item.name}) → ${item.country}: ${BECAUSE}`)
  if (!WRITE) {
    console.log('dry run — nothing written (add --write)')
    return
  }
  // Back into the dataset's own order (dated first, then most pressed).
  pool.countries[item.country] = [...list, item.movedRecord].sort(byDatedThenPressed)
  writeFileSync(POOL_PATH, `${JSON.stringify(pool, null, 2)}\n`)
  writeFileSync(
    HELD_PATH,
    `${JSON.stringify(
      {
        ...held,
        generatedAt: new Date().toISOString().slice(0, 10),
        cases: held.cases.filter((entry) => entry !== item),
        released: [
          ...(held.released ?? []),
          { caseKey: key, country: item.country, name: item.name, releasedOn: new Date().toISOString().slice(0, 10), because: BECAUSE },
        ],
      },
      null,
      1,
    )}\n`,
  )
}

function holdOne(key) {
  if (!BECAUSE) throw new Error('--hold needs --because "<the evidence>"')
  const [code, kind, id] = key.split('|')
  if (kind !== 'dg' || !code || !id) throw new Error(`${key} is not a CC|dg|ID key`)
  const held = loadHeld()
  if (held.cases.some((item) => item.caseKey === key)) throw new Error(`${key} is already held`)
  if ((held.released ?? []).some((item) => item.caseKey === key)) {
    throw new Error(`${key} was released on evidence — not re-held here`)
  }
  const pool = readJson(POOL_PATH)
  const list = pool.countries[code] ?? []
  const entry = list.find((artist) => String(artist.discogsArtistId) === id)
  if (!entry) throw new Error(`${key} is not in the ${code} pool`)
  console.log(`hold ${key} (${entry.name}): ${BECAUSE}`)
  if (!WRITE) {
    console.log('dry run — nothing written (add --write)')
    return
  }
  pool.countries[code] = list.filter((artist) => artist !== entry)
  writeFileSync(POOL_PATH, `${JSON.stringify(pool, null, 2)}\n`)
  const item = {
    caseKey: key,
    country: code,
    name: entry.name,
    discogsArtistId: entry.discogsArtistId,
    reason: 'hand-checked-foreign',
    ruledOn: TODAY,
    heldOn: TODAY,
    evidence: { source: 'hand-check', finding: BECAUSE },
    edgeNeeded: 'performed or based in the pool country',
    movedRecord: entry,
  }
  writeFileSync(
    HELD_PATH,
    `${JSON.stringify({ ...held, generatedAt: TODAY, cases: [...held.cases, item] }, null, 1)}\n`,
  )
}

if (RELEASE) release(RELEASE)
else if (HOLD_ONE) holdOne(HOLD_ONE)
else hold()
