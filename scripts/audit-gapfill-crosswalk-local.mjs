/**
 * Gap-fill crosswalk, LOCAL (Dec 2, 2026) — the Aug 25 foreign-catalog
 * leak detector (scripts/audit-gapfill-crosswalk.mjs) re-run over the
 * CURRENT pool from the MusicBrainz dump indexes, with no network.
 *
 * Same evidence, ID-level only, no name matching anywhere:
 *   gap-fill entry's Discogs artist id
 *     → MB artists whose own Discogs url relation names that page
 *       (data/mb-dump/artist-links)
 *     → MB's country for that artist (data/mb-dump/artist-names rows:
 *       the dump's `country`, which MB resolves from a city area too —
 *       the API pass read only a country-type area, so "Denver" or
 *       "Paris" counted as unplaced there)
 *     → compared with the pool's country.
 * Also recorded: the begin area's country (data/mb-dump/area-parents
 * walk), so a hold can tell an emigrant born or formed in the pool
 * country from a foreign act whose record was only pressed there.
 *
 * Classes, as before: foreign-catalog (MB country ≠ pool),
 * local-dedup-miss (MB country = pool), unplaced (MB has no country).
 * A Soviet Union / Yugoslavia / Czechoslovakia / East Germany area is
 * no contradiction for a pool inside it, so it is classed
 * `historical-area`, never foreign-catalog.
 *
 *   node scripts/audit-gapfill-crosswalk-local.mjs
 * Report: data/gapfill-crosswalk-local-report.json (committed — the
 * evidence scripts/hold-origin-foreign-catalog.mjs --crosswalk reads).
 */
import { createReadStream, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import readline from 'node:readline'
import { COUNTRIES } from './lib/gap-fill-countries.mjs'
import { classifyCrosswalk } from './lib/originEvidence.mjs'

const POOL_PATH = 'lib/explore/extra-artists.json'
const LINKS_DIR = 'data/mb-dump/artist-links'
const NAMES_DIR = 'data/mb-dump/artist-names'
const AREAS_PATH = 'data/mb-dump/area-parents.json'
const REPORT_PATH = 'data/gapfill-crosswalk-local-report.json'

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

async function* jsonLines(path) {
  const input = readline.createInterface({ input: createReadStream(path), crlfDelay: Infinity })
  for await (const line of input) if (line) yield JSON.parse(line)
}

const shards = (dir) =>
  readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .sort()
    .map((name) => join(dir, name))

/** Discogs artist id → the pool entries carrying it. */
function poolByDiscogsId(pool) {
  const byId = new Map()
  for (const [code, list] of Object.entries(pool.countries)) {
    for (const entry of list) {
      if (entry.discogsArtistId == null) continue
      const id = String(entry.discogsArtistId)
      byId.set(id, [...(byId.get(id) ?? []), { code, entry }])
    }
  }
  return byId
}

/** Discogs id → MB artists whose own url relation names that Discogs page. */
async function mbLinkedTo(wanted) {
  const linked = new Map()
  for (const path of shards(LINKS_DIR)) {
    for await (const row of jsonLines(path)) {
      for (const id of row.dg ?? []) {
        if (wanted.has(id)) linked.set(id, [...(linked.get(id) ?? []), row.a])
      }
    }
  }
  return linked
}

/** MB facts for the linked artists (a name row carries the whole record). */
async function mbFacts(mbids) {
  const facts = new Map()
  for (const path of shards(NAMES_DIR)) {
    for await (const { r: record } of jsonLines(path)) {
      if (!mbids.has(record.id) || facts.has(record.id)) continue
      facts.set(record.id, {
        name: record.name,
        type: record.type ?? null,
        disambiguation: record.disambiguation ?? '',
        area: record.area?.name ?? null,
        country: record.country ?? null,
        beginArea: record['begin-area']?.name ?? null,
        beginAreaId: record['begin-area']?.id ?? null,
      })
    }
  }
  return facts
}

/** The country-type area an area sits in (by MB's own `part of` chain), or null. */
function countryOfArea(areas, areaId) {
  const seen = new Set()
  let current = areaId
  while (current && areas[current] && !seen.has(current)) {
    seen.add(current)
    const [name, type, parent] = areas[current]
    if (type === 'Country') return name
    current = parent
  }
  return null
}

async function main() {
  for (const path of [POOL_PATH, LINKS_DIR, NAMES_DIR, AREAS_PATH]) {
    if (!existsSync(path)) throw new Error(`${path} is missing — this audit needs the local MusicBrainz dump indexes`)
  }
  const pool = readJson(POOL_PATH)
  const areas = readJson(AREAS_PATH).areas
  const byDiscogsId = poolByDiscogsId(pool)
  const linked = await mbLinkedTo(byDiscogsId)
  const facts = await mbFacts(new Set([...linked.values()].flat()))

  const leaks = []
  for (const [discogsId, mbids] of linked) {
    for (const { code, entry } of byDiscogsId.get(discogsId)) {
      for (const mbid of mbids) {
        const fact = facts.get(mbid)
        if (!fact) continue
        leaks.push({
          pool: code,
          gapFillName: entry.name,
          gapFillSource: entry.source ?? null,
          discogsArtistId: entry.discogsArtistId,
          mbid,
          mbName: fact.name,
          mbType: fact.type,
          mbArea: fact.area,
          mbAreaCountry: fact.country,
          mbBeginArea: fact.beginArea,
          mbBeginAreaCountry: fact.beginAreaId ? countryOfArea(areas, fact.beginAreaId) : null,
          poolMbArea: COUNTRIES[code]?.mbArea ?? null,
          mbDisambiguation: fact.disambiguation,
          class: classifyCrosswalk(fact.country, code),
        })
      }
    }
  }
  const byClass = {}
  for (const leak of leaks) byClass[leak.class] = (byClass[leak.class] ?? 0) + 1
  const entries = [...byDiscogsId.values()].reduce((sum, list) => sum + list.length, 0)
  const report = {
    generatedAt: new Date().toISOString().slice(0, 10),
    method:
      'Local MusicBrainz dump: artist-links (MB url relation to discogs.com/artist/{id}) → linked MB artists → MB country ' +
      '(resolved from city areas too) vs pool country; begin area walked to its country. ID-level evidence only; no name matching anywhere.',
    sources: {
      artistLinks: readJson('data/mb-dump/artist-index-meta.json').snapshot ?? null,
      artistNames: readJson('data/mb-dump/artist-names-meta.json').snapshot ?? null,
      areas: readJson(AREAS_PATH).snapshot ?? null,
    },
    totals: { entriesWithDiscogsId: entries, entriesWithMbLink: leaks.length ? new Set(leaks.map((l) => `${l.pool}|${l.discogsArtistId}`)).size : 0 },
    byClass,
    leaks,
  }
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 1)}\n`)
  console.log(JSON.stringify({ totals: report.totals, byClass }, null, 2))
  console.log(`→ ${REPORT_PATH}`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error('Fatal:', error)
    process.exit(1)
  })
}
