import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countryLabel } from './countryFlag'

test('a country code becomes its flag and its name', () => {
  assert.deepEqual(countryLabel('US'), { flag: '🇺🇸', name: 'United States' })
  assert.deepEqual(countryLabel('GB'), { flag: '🇬🇧', name: 'United Kingdom' })
  assert.deepEqual(countryLabel('PL'), { flag: '🇵🇱', name: 'Poland' })
})

test('a code no country has gets no flag and keeps its letters', () => {
  assert.deepEqual(countryLabel('XX'), { flag: '', name: 'XX' })
  assert.deepEqual(countryLabel('AA'), { flag: '', name: 'AA' })
})

test('a name that is not a two-letter code is shown as it came', () => {
  assert.deepEqual(countryLabel('Germany'), { flag: '', name: 'Germany' })
  assert.deepEqual(countryLabel('us'), { flag: '', name: 'us' })
  assert.deepEqual(countryLabel('USA'), { flag: '', name: 'USA' })
})

test('the stand-in names are written as plain words', () => {
  assert.deepEqual(countryLabel('unknown'), { flag: '', name: 'Unknown' })
  assert.deepEqual(countryLabel('unreadable_name'), { flag: '', name: 'Unreadable name' })
})

test('a territory with a code and a flag of its own is shown like a country', () => {
  assert.deepEqual(countryLabel('XK'), { flag: '🇽🇰', name: 'Kosovo' })
})

test('a name that is also a word built into the language is only a name', () => {
  assert.deepEqual(countryLabel('constructor'), { flag: '', name: 'constructor' })
  assert.deepEqual(countryLabel('toString'), { flag: '', name: 'toString' })
})
