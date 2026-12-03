/**
 * The origin crosswalk's judgments (owner, Dec 2 2026: "clean up the
 * artists filed under the wrong country, like Scorpions and Van Halen
 * under Paraguay").
 *   node --test scripts/test/origin-evidence.test.mjs
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyCrosswalk, keptOnEvidence } from '../lib/originEvidence.mjs'

const row = (fields) => ({ pool: 'PY', discogsArtistId: 63552, class: 'foreign-catalog', poolMbArea: 'Paraguay', ...fields })

test('MB country against the pool', () => {
  assert.equal(classifyCrosswalk('DE', 'PY'), 'foreign-catalog')
  assert.equal(classifyCrosswalk('PY', 'PY'), 'local-dedup-miss')
  assert.equal(classifyCrosswalk(null, 'PY'), 'unplaced')
})

test('a Soviet or Yugoslav area is no contradiction for a pool inside it', () => {
  assert.equal(classifyCrosswalk('SU', 'UZ'), 'historical-area')
  assert.equal(classifyCrosswalk('SU', 'AM'), 'historical-area')
  assert.equal(classifyCrosswalk('YU', 'XK'), 'historical-area')
  // …but it is another country for a pool that was never part of it.
  assert.equal(classifyCrosswalk('SU', 'PY'), 'foreign-catalog')
  assert.equal(classifyCrosswalk('YU', 'AL'), 'foreign-catalog')
})

test('a foreign act pressed in the pool country has no evidence to stay', () => {
  const scorpions = { name: 'Scorpions', source: 'discogs', reinstatedBy: 'dedup-rule-v3' }
  assert.equal(keptOnEvidence(scorpions, [row({ mbAreaCountry: 'DE', mbBeginAreaCountry: 'Germany' })]), null)
})

test('born or formed in the pool country stays (the emigrant)', () => {
  const thanhThuy = { name: 'Thanh Thúy', source: 'discogs' }
  const rows = [row({ pool: 'VN', poolMbArea: 'Vietnam', mbAreaCountry: 'US', mbBeginAreaCountry: 'Vietnam' })]
  assert.equal(keptOnEvidence(thanhThuy, rows), 'born-or-formed-here')
})

test('MB also filing the same Discogs page in the pool country stays', () => {
  const rows = [row({ mbAreaCountry: 'AR' }), row({ class: 'local-dedup-miss', mbAreaCountry: 'PY' })]
  assert.equal(keptOnEvidence({ source: 'discogs' }, rows), 'musicbrainz-also-files-it-here')
})

test('a Wikidata-pass entry stays: its Discogs link may be a namesake', () => {
  assert.equal(keptOnEvidence({ source: 'wikidata' }, [row({ mbAreaCountry: 'IT' })]), 'wikidata-sourced')
})

test('a hand-read case stays, keyed by pool and Discogs id only', () => {
  const rows = [row({ pool: 'TT', discogsArtistId: 310507, poolMbArea: 'Trinidad and Tobago', mbAreaCountry: 'JM' })]
  assert.equal(keptOnEvidence({ source: 'discogs' }, rows, new Set(['TT|dg|310507'])), 'hand-read')
  assert.equal(keptOnEvidence({ source: 'discogs' }, rows, new Set(['JM|dg|310507'])), null)
})

test('an unknown begin area is not evidence either way', () => {
  assert.equal(keptOnEvidence({ source: 'discogs' }, [row({ mbAreaCountry: 'US', mbBeginAreaCountry: null })]), null)
})
