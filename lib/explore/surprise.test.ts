import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pickSurprise, type SurpriseData } from './surprise'

const data = (quickStarts: Set<string> | null): SurpriseData => ({
  countryCounts: { AA: { 1957: 50 }, BB: { 1975: 50 } },
  stateCounts: {},
  countryNames: new Map([['AA', 'Slowland'], ['BB', 'Quickland']]),
  quickStarts,
})

test('lands where a song is ready', () => {
  for (let i = 0; i < 50; i++) assert.equal(pickSurprise(data(new Set(['BB:1970'])), [], new Set())?.code, 'BB')
})

test('a repeat that plays beats a new place that may not', () => {
  assert.equal(pickSurprise(data(new Set(['BB:1970'])), [], new Set(['BB:1975']))?.code, 'BB')
})

test('without the file, or with nothing ready, it still lands somewhere', () => {
  assert.ok(pickSurprise(data(null), [], new Set()))
  assert.ok(pickSurprise(data(new Set()), [], new Set()))
})
