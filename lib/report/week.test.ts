import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  isWeekStart,
  lastCompleteWeek,
  weekBefore,
  weekInstants,
  weekStarting,
} from './week'

test('the report covers the last full Monday-to-Sunday week, on UTC', () => {
  // A Monday, a quarter past midnight UTC: the week that just closed.
  const week = lastCompleteWeek(new Date('2026-12-07T00:15:00Z'))
  assert.equal(week.start, '2026-11-30')
  assert.equal(week.end, '2026-12-06')
  assert.deepEqual(week.days, [
    '2026-11-30',
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
    '2026-12-06',
  ])
})

test('a week still running is never the one reported', () => {
  // Sunday night: this week has a minute left, so the one before it.
  assert.equal(lastCompleteWeek(new Date('2026-12-06T23:59:59Z')).start, '2026-11-23')
  // Midweek.
  assert.equal(lastCompleteWeek(new Date('2026-12-03T12:00:00Z')).start, '2026-11-23')
})

test('weeks cross month and year ends', () => {
  const week = lastCompleteWeek(new Date('2027-01-04T00:15:00Z'))
  assert.equal(week.start, '2026-12-28')
  assert.equal(week.end, '2027-01-03')
})

test('the week before is the seven days before', () => {
  const before = weekBefore(weekStarting('2026-11-30'))
  assert.equal(before.start, '2026-11-23')
  assert.equal(before.end, '2026-11-29')
})

test('only a real Monday names a week', () => {
  assert.ok(isWeekStart('2026-11-30'))
  assert.ok(!isWeekStart('2026-12-01')) // a Tuesday
  assert.ok(!isWeekStart('2026-13-07')) // no such month
  assert.ok(!isWeekStart('2026-02-30')) // no such day
  assert.ok(!isWeekStart('2026-11-30T00:00:00Z'))
  assert.ok(!isWeekStart(20261130))
  assert.ok(!isWeekStart(null))
  assert.throws(() => weekStarting('2026-12-01'))
})

test('a week runs from its first instant to the first instant after it', () => {
  assert.deepEqual(weekInstants(weekStarting('2026-11-30')), {
    from: '2026-11-30T00:00:00.000Z',
    until: '2026-12-07T00:00:00.000Z',
  })
})
