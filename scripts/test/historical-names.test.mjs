import assert from 'node:assert/strict'
import { test } from 'node:test'
import { COUNTRIES, filedAfterNameEnded } from '../lib/gap-fill-countries.mjs'

test('Benin and Burkina Faso sweep their pre-independence-era names as historical strings', () => {
  assert.deepEqual(COUNTRIES.BJ.discogs, ['Benin', 'Dahomey'])
  assert.deepEqual(COUNTRIES.BJ.historical, ['Dahomey'])
  assert.deepEqual(COUNTRIES.BF.discogs, ['Burkina Faso', 'Upper Volta'])
  assert.deepEqual(COUNTRIES.BF.historical, ['Upper Volta'])
})

test('a release filed under an old name but dated after the rename is a filing error', () => {
  // A 1996 Mozart CD and a 2025 LP filed under names that had ended.
  assert.equal(filedAfterNameEnded(COUNTRIES.BJ, 'Dahomey', 1996), true)
  assert.equal(filedAfterNameEnded(COUNTRIES.BF, 'Upper Volta', 2025), true)
})

test('releases up to the rename year, and undated ones, stand', () => {
  assert.equal(filedAfterNameEnded(COUNTRIES.BJ, 'Dahomey', 1975), false)
  assert.equal(filedAfterNameEnded(COUNTRIES.BJ, 'Dahomey', 1968), false)
  assert.equal(filedAfterNameEnded(COUNTRIES.BF, 'Upper Volta', 1984), false)
  assert.equal(filedAfterNameEnded(COUNTRIES.BJ, 'Dahomey', null), false)
  assert.equal(filedAfterNameEnded(COUNTRIES.BJ, 'Dahomey', 0), false)
})

test('the current names and countries without an end year are never cut', () => {
  assert.equal(filedAfterNameEnded(COUNTRIES.BJ, 'Benin', 2024), false)
  assert.equal(filedAfterNameEnded(COUNTRIES.BF, 'Burkina Faso', 2024), false)
  assert.equal(filedAfterNameEnded(COUNTRIES.VN, 'South Vietnam', 1990), false)
})
