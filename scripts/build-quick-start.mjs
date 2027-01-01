/**
 * BUILD — the small files behind "music within five seconds"
 * (owner, Dec 30 2026):
 *
 *   lib/play/ready-songs.json   { mbid: [[videoId, song, year], …] }
 *     Every On this day song that already carries a verified video, by
 *     artist. The place queue can start on these with no lookup at all.
 *
 *   public/data/quick-start.json   { place: [decade, …] }
 *     The place-decades where a song is likely to be found at once: at
 *     least READY_MIN artists with a ready song, or LEADS_MIN artists with
 *     a Discogs lead dated to the decade. "Surprise me" lands on these.
 *     (Hand-checked sample, Nov 19 2026: about 4 in 10 artists with a lead
 *     for the decade resolve to a song from it, so 6 leads ≈ 95%.)
 *
 *   lib/play/quick-leads/<decade>.json   { mbid: [[videoId, work, 1?], …] }
 *     The Discogs leads that may be from that decade, date corrections
 *     applied, at most three an artist (lib/play/quickLeads.ts).
 *
 * Reads committed data only; no network, no quota.
 *   node --import ./scripts/test/resolve-ts.mjs scripts/build-quick-start.mjs
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { matchKey } from '../lib/play/artistMatch.ts'
import { YEAR_MAX } from '../lib/explore/counts.ts'
import { datedLeads, LEADS_PER_ARTIST } from '../lib/play/queue/quickStart.ts'
import { loadPlaces, POOL_LIMIT, UNDATED_FLOOR } from './lib/placePools.mjs'

const ROOT = process.cwd()
const READY_MIN = 2
const LEADS_MIN = 6
/** Years sampled in each decade: a place counts only if both would start. */
const SAMPLE_OFFSETS = [2, 7]
const LAST_YEAR = YEAR_MAX

const readJson = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'))
const decadeOf = (year) => Math.floor(year / 10) * 10

/** mbid → era-date corrections (lib/explore/rgDating.ts). */
const dating = Object.assign(
  {},
  ...readdirSync(join(ROOT, 'lib/explore/rg-dating'))
    .filter((file) => file !== 'index.json')
    .map((file) => readJson(`lib/explore/rg-dating/${file}`)),
)

function readySongs() {
  const songs = new Map()
  for (const file of readdirSync(join(ROOT, 'lib/explore/on-this-day')).sort()) {
    if (!/^\d\d\.json$/.test(file)) continue
    for (const day of Object.values(readJson(`lib/explore/on-this-day/${file}`).days)) {
      for (const item of day.items) {
        if (!item.v || !item.a) continue
        const held = songs.get(item.a) ?? []
        if (held.some(([videoId]) => videoId === item.v)) continue
        const song = item.vs ?? item.t
        held.push([item.v, song, dating[item.a]?.s[matchKey(song)] ?? item.y])
        songs.set(item.a, held)
      }
    }
  }
  return songs
}

/** decade → mbid → its leads that may be from that decade. */
function leadsByDecade(names) {
  const decades = new Map()
  const dir = 'lib/play/discogs-videos'
  for (const file of readdirSync(join(ROOT, dir)).sort()) {
    if (file === 'index.json') continue
    for (const [mbid, rows] of Object.entries(readJson(`${dir}/${file}`))) {
      const corrections = dating[mbid] ?? null
      const years = rows.map(([, work, year]) => corrections?.s[matchKey(work)] ?? year)
      for (const decade of new Set(years.flatMap((year) => (year ? [decadeOf(year)] : [])))) {
        const leads = datedLeads(rows, decade, corrections, names.get(mbid) ?? '')
        const usable = [...leads.filter((lead) => lead.era === 'in-era'), ...leads.filter((lead) => lead.era === 'check')]
        if (usable.length === 0) continue
        if (!decades.has(decade)) decades.set(decade, new Map())
        decades.get(decade).set(
          mbid,
          usable.slice(0, LEADS_PER_ARTIST).map(({ videoId, work, era }) => (era === 'check' ? [videoId, work, 1] : [videoId, work])),
        )
      }
    }
  }
  return decades
}

/** The place's pool in one year — the same rule as walkPools. */
function poolIn(ordered, year) {
  const pool = []
  for (const artist of ordered) {
    if (pool.length >= POOL_LIMIT) break
    if (artist.cs !== null && artist.cs > year) continue
    if (artist.end !== null && artist.end < year) continue
    if (artist.cs === null && year < UNDATED_FLOOR) continue
    pool.push(artist)
  }
  return pool
}

const songs = readySongs()
const songDecades = new Map([...songs].map(([mbid, rows]) => [mbid, new Set(rows.map(([, , year]) => decadeOf(year)))]))
const places = loadPlaces(ROOT)
const leads = leadsByDecade(new Map([...places.values()].flatMap((place) => place.artists.map(({ id, name }) => [id, name]))))

const quick = {}
for (const [code, place] of places) {
  const byWeight = [...place.artists].sort((a, b) => b.w - a.w)
  const ordered = [...byWeight.filter((a) => a.cs !== null), ...byWeight.filter((a) => a.cs === null)]
  const decades = []
  for (let decade = 1900; decade <= LAST_YEAR; decade += 10) {
    const starts = SAMPLE_OFFSETS.map((offset) => Math.min(decade + offset, LAST_YEAR)).every((year) => {
      const pool = poolIn(ordered, year)
      const count = (has) => pool.filter((artist) => has(artist.id)).length
      return (
        count((id) => songDecades.get(id)?.has(decade)) >= READY_MIN ||
        count((id) => leads.get(decade)?.has(id)) >= LEADS_MIN
      )
    })
    if (starts) decades.push(decade)
  }
  if (decades.length > 0) quick[code] = decades
}

const sorted = (entries) => Object.fromEntries([...entries].sort(([a], [b]) => (a < b ? -1 : 1)))
writeFileSync(join(ROOT, 'lib/play/ready-songs.json'), `${JSON.stringify(sorted(songs))}\n`)
mkdirSync(join(ROOT, 'lib/play/quick-leads'), { recursive: true })
for (const [decade, artists] of leads) {
  writeFileSync(join(ROOT, `lib/play/quick-leads/${decade}.json`), `${JSON.stringify(sorted(artists))}\n`)
}
writeFileSync(join(ROOT, 'public/data/quick-start.json'), `${JSON.stringify(sorted(Object.entries(quick)))}\n`)
console.log(
  `quick-start: ${[...songs.values()].flat().length} ready songs, ${songs.size} artists; ` +
    `${Object.values(quick).flat().length} place-decades in ${Object.keys(quick).length} places`,
)
