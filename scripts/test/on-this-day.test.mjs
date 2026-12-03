/**
 * "On this day" (owner, Oct 10 2026): music released on a calendar day
 * in past years, from any country — ONLY exact release dates, and an
 * honest account when a day has little.
 *   node --test scripts/test/on-this-day.test.mjs
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { correctedAway, exactDay, headlineCounts, isOriginalMbGroup, reconcileListedDay, releaseIdOf, selectDay, stillOnSite } from '../lib/onThisDay.mjs'

test('only a real, exact day counts — never a year, a month, a placeholder Jan 1 or the future', () => {
  const today = '2026-10-10'
  assert.deepEqual(exactDay('1975-03-12', today), { year: 1975, monthDay: '03-12' })
  assert.equal(exactDay('1975', today), null)
  assert.equal(exactDay('1975-03', today), null)
  assert.equal(exactDay('1975-03-00', today), null)
  assert.equal(exactDay('1975-00-12', today), null)
  assert.equal(exactDay('1975-13-12', today), null)
  assert.equal(exactDay('1975-02-30', today), null)
  assert.equal(exactDay('1975-01-01', today), null)
  assert.equal(exactDay('2026-10-11', today), null)
  assert.equal(exactDay('1850-05-05', today), null)
  assert.deepEqual(exactDay('1976-02-29', today), { year: 1976, monthDay: '02-29' })
  assert.equal(exactDay('1975-02-29', today), null)
  assert.equal(exactDay(null, today), null)
})

test('an original group is an album, single or EP with no secondary type', () => {
  assert.equal(isOriginalMbGroup({ p: 'Album' }), true)
  assert.equal(isOriginalMbGroup({ p: 'Single', s: [] }), true)
  assert.equal(isOriginalMbGroup({ p: 'Album', s: ['Compilation'] }), false)
  assert.equal(isOriginalMbGroup({ p: 'Album', s: ['Live'] }), false)
  assert.equal(isOriginalMbGroup({ p: 'Other' }), false)
  assert.equal(isOriginalMbGroup({ p: undefined }), false)
})

test('an era-dating correction that disagrees with the year means the date is a reissue date', () => {
  const dating = { s: { 'ben hur': 1959 }, a: { 'rg-1': [1951, 1961] } }
  assert.equal(correctedAway({ i: 'rg-x', t: 'Ben-Hur' }, 1960, dating), true)
  assert.equal(correctedAway({ i: 'rg-x', t: 'Ben Hur' }, 1959, dating), false)
  assert.equal(correctedAway({ i: 'rg-1', t: 'Anything' }, 1995, dating), true)
  assert.equal(correctedAway({ i: 'rg-1', t: 'Anything' }, 1955, dating), false)
  assert.equal(correctedAway({ i: 'rg-2', t: 'Other' }, 1980, null), false)
})

const item = (year, country, weight, extra = {}) => ({ y: year, c: country, w: weight, t: `${country}${year}${weight}`, ...extra })

test('a day keeps a decade-balanced, country-diverse selection and counts everything', () => {
  const items = [
    ...Array.from({ length: 40 }, (_, n) => item(2020 + (n % 6), n % 2 ? 'US' : 'GB', 100 - n)),
    item(1964, 'JM', 3), item(1966, 'US', 50),
    ...Array.from({ length: 9 }, (_, n) => item(2015, 'US', 90 - n)),
    item(1985, 'GH', 1, { gapFill: true }),
  ]
  const day = selectDay(items, { perDecade: 6 })
  assert.equal(day.total, items.length)
  assert.equal(day.byDecade['1960'], 2)
  assert.equal(day.byDecade['2020'], 40)
  assert.equal(day.byCountry.JM, 1)
  // Old decades keep everything they have.
  assert.ok(day.items.some((entry) => entry.c === 'JM'))
  // No decade holds more than its quota; countries take turns within it.
  const in2020 = day.items.filter((entry) => entry.y >= 2020)
  assert.equal(in2020.length, 6)
  assert.ok(in2020.filter((entry) => entry.c === 'US').length <= 3)
  // Gap-fill places are rare on the old record: always kept before 2000.
  assert.ok(day.items.some((entry) => entry.gapFill))
  // Chronological, oldest first.
  assert.deepEqual(day.items.map((entry) => entry.y), [...day.items.map((entry) => entry.y)].sort((a, b) => a - b))
})

test('an empty day is an honest zero', () => {
  assert.deepEqual(selectDay([], { perDecade: 6 }), { total: 0, byDecade: {}, byCountry: {}, items: [] })
})

test('after 2000 a decade is shared round-robin across countries, gap-fill or not — no flood', () => {
  const items = [
    ...Array.from({ length: 30 }, (_, n) => item(2021, 'MD', 2, { gapFill: true, t: `md${n}` })),
    ...Array.from({ length: 10 }, (_, n) => item(2022, 'US', 90 - n)),
    ...Array.from({ length: 10 }, (_, n) => item(2023, 'JP', 80 - n)),
    item(2024, 'NG', 5),
  ]
  const day = selectDay(items, { perDecade: 8 })
  const counts = {}
  for (const entry of day.items) counts[entry.c] = (counts[entry.c] ?? 0) + 1
  assert.equal(day.items.length, 8)
  assert.deepEqual(Object.keys(counts).sort(), ['JP', 'MD', 'NG', 'US'])
  assert.ok(counts.MD <= 3)
})

test('a decade with room shows everything it has, even when one country holds it all', () => {
  const items = [item(1952, 'US', 9), item(1955, 'US', 8), item(1957, 'US', 7), item(1958, 'US', 6)]
  const day = selectDay(items, { perDecade: 12 })
  assert.equal(day.items.length, 4)
})

test('headline counts: each release of the day file once, listed releases as listed', () => {
  const dayFile = {
    artists: [['Queen', 'GB', 'mb-queen', []], ['Gap Band', 'GH', null, []]],
    items: [
      [1965, 'Early', 'Single', 0, 0],
      [1975, 'Highlife', 'LP', 1, 4242],
      [2015, 'Late', 'Album', 0, 0],
      [2015, 'Late', 'Album', 0, 0],
    ],
  }
  // The listed copy of 'Late' says US; a listed 1970 release the file lacks.
  const listed = [
    { y: 2015, t: 'Late', c: 'US', a: 'mb-queen' },
    { y: 1970, t: 'Only Listed', c: 'GB', a: 'mb-queen' },
  ]
  assert.deepEqual(headlineCounts(dayFile, listed), {
    total: 4,
    byDecade: { 1960: 1, 1970: 2, 2010: 1 },
    byCountry: { GB: 2, GH: 1, US: 1 },
  })
  assert.equal(headlineCounts(dayFile, []).total, 3)
})

test('a listed release stays only while its artist is on the site', () => {
  const mb = new Set(['mb-queen'])
  const pool = new Set([4242])
  assert.equal(stillOnSite({ a: 'mb-queen' }, mb, pool), true)
  assert.equal(stillOnSite({ a: 'mb-gone' }, mb, pool), false)
  assert.equal(stillOnSite({ gapFill: true, ga: 4242 }, mb, pool), true)
  // Scorpions (Discogs 63552) left the Paraguay pool (data/origin-held.json).
  assert.equal(stillOnSite({ gapFill: true, ga: 63552 }, mb, pool), false)
  // No credited id to judge by: kept.
  assert.equal(stillOnSite({ gapFill: true }, mb, pool), true)
})

test('listed releases follow the pass: kept, moved country, co-credit, gone, merged', () => {
  const queen = { y: 1975, t: 'Bohemian Rhapsody', k: 'Single', c: 'GB', n: 'Queen', a: 'mb-q', rg: 'rg-1', g: [], h: 'GB', v: 'vid1', vt: 'x', vs: 'y' }
  const moved = { y: 1980, t: 'Moved', k: 'Album', c: 'BR', n: 'Wing', a: 'mb-w', rg: 'rg-2', g: [], h: 'BR', v: 'vid2', vt: 'x', vs: 'y' }
  const cocredit = { y: 1972, t: 'Serenade', k: 'LP', c: 'TT', n: 'Held Act', g: [], dg: 99, ga: 1, gapFill: true, v: 'vid3', vt: 'x', vs: 'y' }
  const gone = { y: 1995, t: 'Wind', k: 'CD', c: 'PY', n: 'Scorpions', g: [], dg: 7, ga: 63552, gapFill: true, v: 'vid4', vt: 'x', vs: 'y' }
  const twin = { ...queen, rg: 'rg-3', v: undefined, vt: undefined, vs: undefined }
  const pass = [
    { md: '01-02', w: 9, y: 1975, t: 'Bohemian Rhapsody', k: 'Single', c: 'GB', n: 'Queen', a: 'mb-q', rg: 'rg-1', g: [], h: 'GB' },
    { md: '01-02', w: 1, y: 1980, t: 'Moved', k: 'Album', c: 'HK', n: 'Wing', a: 'mb-w', rg: 'rg-2', g: [], h: 'HK' },
    { md: '01-02', w: 2, y: 1972, t: 'Serenade', k: 'LP', c: 'TT', n: 'Still Here', g: [], dg: 99, ga: 2, gapFill: true, h: 'TT' },
    { md: '01-02', w: 9, y: 1975, t: 'Bohemian Rhapsody', k: 'Single', c: 'GB', n: 'Queen', a: 'mb-q', rg: 'rg-3', g: [], h: 'GB' },
  ]
  const passByRelease = new Map(pass.map((item) => [releaseIdOf(item), item]))
  const { items, changes } = reconcileListedDay([twin, queen, moved, cocredit, gone], passByRelease, (item) => item.ga !== 63552)
  // Two release groups of one song are one row, and the verified one wins.
  assert.deepEqual(items.map((item) => item.t), ['Bohemian Rhapsody', 'Moved', 'Serenade'])
  assert.equal(items[0], queen)
  // A moved artist keeps the video and takes the new country and place.
  assert.deepEqual([items[1].c, items[1].h, items[1].v], ['HK', 'HK', 'vid2'])
  // A co-credited artist still on the site carries the release, unverified.
  assert.deepEqual([items[2].n, items[2].ga, items[2].v, items[2].md, items[2].w], ['Still Here', 2, undefined, undefined, undefined])
  assert.deepEqual({ ...changes, dropped: changes.dropped.map((item) => item.n) }, { recountried: 1, repointed: 1, merged: 1, dropped: ['Scorpions'] })
})

test('a listed release the pass lacks stays while its artist is on the site', () => {
  const lone = { y: 1960, t: 'Old', c: 'GH', n: 'Band', g: [], dg: 5, ga: 3, gapFill: true }
  const { items } = reconcileListedDay([lone], new Map(), () => true)
  assert.deepEqual(items, [lone])
  assert.deepEqual(reconcileListedDay([lone], new Map(), () => false).items, [])
})
