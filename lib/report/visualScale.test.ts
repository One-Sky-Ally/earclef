import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  BAR_FULL_PERCENT,
  PLOT_HEIGHT,
  barPercent,
  change,
  columnHeight,
  dayParts,
  figure,
  weekLabel,
} from './visualScale'

test('a bar is as long as its share of the longest one', () => {
  assert.equal(barPercent(5, 5), BAR_FULL_PERCENT)
  assert.equal(barPercent(2, 4), BAR_FULL_PERCENT / 2)
  assert.equal(barPercent(0, 5), 0)
})

test('a small count still draws a bar, and nothing draws past the longest', () => {
  assert.ok(barPercent(1, 100000) >= 1)
  assert.equal(barPercent(9, 5), BAR_FULL_PERCENT)
})

test('with nothing to compare against, no bar is drawn', () => {
  assert.equal(barPercent(3, 0), 0)
  assert.equal(barPercent(-2, 5), 0)
  assert.equal(barPercent(Number.NaN, 5), 0)
})

test('a column is as tall as its share of the tallest one', () => {
  assert.equal(columnHeight(18, 18), PLOT_HEIGHT)
  assert.equal(columnHeight(9, 18), PLOT_HEIGHT / 2)
  assert.equal(columnHeight(0, 18), 0)
  assert.ok(columnHeight(1, 100000) >= 2, 'a small count still shows')
  assert.equal(columnHeight(30, 18), PLOT_HEIGHT)
  assert.equal(columnHeight(3, 0), 0)
})

test('how a figure moved since the week before', () => {
  assert.deepEqual(change(5, 49), { direction: 'down', by: 44 })
  assert.deepEqual(change(49, 5), { direction: 'up', by: 44 })
  assert.deepEqual(change(3, 3), { direction: 'same', by: 0 })
})

test('a figure that is missing on either side is not compared', () => {
  assert.equal(change(null, 3), null)
  assert.equal(change(3, null), null)
})

test('figures are written in full until they are long, then shortened', () => {
  assert.equal(figure(0), '0')
  assert.equal(figure(999), '999')
  assert.equal(figure(1284), '1,284')
  assert.equal(figure(9999), '9,999')
  assert.equal(figure(10000), '10K')
  assert.equal(figure(12940), '12.9K')
  assert.equal(figure(4200000), '4.2M')
})

test('a shortened figure never runs past four characters and a unit', () => {
  // From a hundred of a unit up, the decimal is dropped: a headline tile is narrow on a phone.
  assert.equal(figure(99_940), '99.9K')
  assert.equal(figure(142_100), '142K')
  assert.equal(figure(352_100), '352K')
  assert.equal(figure(125_400_000), '125M')
  // Never "1000K": the next unit starts where rounding would reach a thousand.
  assert.equal(figure(999_499), '999K')
  assert.equal(figure(999_500), '1M')
  assert.equal(figure(2_500_000_000), '2.5B')
})

test('a day is labelled by its weekday and date, on UTC', () => {
  assert.deepEqual(dayParts('2026-11-30'), { weekday: 'Mon', date: 30 })
  assert.deepEqual(dayParts('2026-12-06'), { weekday: 'Sun', date: 6 })
})

test('the week is written out with its months and year', () => {
  assert.equal(weekLabel({ start: '2026-11-30', end: '2026-12-06' }), 'Nov 30 – Dec 6, 2026')
  assert.equal(weekLabel({ start: '2026-12-28', end: '2027-01-03' }), 'Dec 28, 2026 – Jan 3, 2027')
})
