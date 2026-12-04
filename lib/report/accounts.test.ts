import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countCreatedIn } from './accounts'
import { weekStarting } from './week'

test('new accounts are the ones created inside the week, as a number', () => {
  const week = weekStarting('2026-11-30')
  const created = [
    '2026-11-29T23:59:59.999Z', // the Sunday before
    '2026-11-30T00:00:00.000Z', // first instant of the week
    '2026-12-03T14:20:00.000Z',
    '2026-12-06T23:59:59.999Z', // last instant of the week
    '2026-12-07T00:00:00.000Z', // the Monday after
  ]
  assert.equal(countCreatedIn(created, week), 3)
})

test('dates that cannot be read are not counted', () => {
  const week = weekStarting('2026-11-30')
  assert.equal(countCreatedIn(['', 'yesterday', '2026-12-01T10:00:00Z'], week), 1)
  assert.equal(countCreatedIn([], week), 0)
})
