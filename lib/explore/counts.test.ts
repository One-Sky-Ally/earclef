/**
 * The globe's year bounds have one home (./counts), and every chart card
 * must be reachable inside them: on Jan 1, 2027 the "through the
 * present" cards ran to 2027 while the year slider still stopped at 2026.
 *   node --import ./scripts/test/resolve-ts.mjs --test lib/explore/counts.test.ts
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { releaseCountLabel, YEAR_MAX, YEAR_MIN } from './counts.ts'
import { generateMockCounts } from './mockCounts.ts'
import { walkPools } from '../../scripts/lib/placePools.mjs'

const { entries } = JSON.parse(
  readFileSync(new URL('./playing.json', import.meta.url), 'utf8'),
) as { entries: { country: string; from: number; to: number }[] }

test('no chart card runs past the years the slider can reach', () => {
  const outside = entries
    .filter((entry) => entry.from < YEAR_MIN || entry.to > YEAR_MAX)
    .map((entry) => `${entry.country} ${entry.from}–${entry.to}`)
  assert.deepEqual(outside, [])
})

test('the simulated counts cover every year up to the last one', () => {
  const { US } = generateMockCounts(['US'], YEAR_MIN, YEAR_MAX)
  assert.equal(Object.keys(US).length, YEAR_MAX - YEAR_MIN + 1)
  assert.ok(US[YEAR_MAX] > 0)
})

test('a year the dataset has not counted yet never reads as zero releases', () => {
  const counts = { US: { '2026': 3774 }, CL: { '2025': 12 } }
  assert.equal(releaseCountLabel(counts, 'US', 2026), '3,774 releases')
  assert.equal(releaseCountLabel(counts, 'CL', 2026), '0 releases')
  assert.equal(releaseCountLabel(counts, 'US', 2027), 'not counted yet')
  assert.equal(releaseCountLabel(counts, null, 2026), '0 releases')
})

test('the song-list scripts walk the same years as the slider', () => {
  const years: number[] = []
  const places = new Map([['AA', { artists: [{ id: 'a', cs: 1800, end: null, w: 1 }] }]])
  walkPools(places, (_code: string, year: number) => years.push(year))
  assert.deepEqual([years[0], years[years.length - 1]], [YEAR_MIN, YEAR_MAX])
})
