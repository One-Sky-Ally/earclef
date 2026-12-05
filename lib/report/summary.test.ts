import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TALLY_SECTIONS } from '../tally/counts'
import type { CloudflareWeek } from './cloudflare'
import {
  DIRECT,
  LIST_LENGTH,
  REPORT_SECTIONS,
  UNREADABLE,
  buildReport,
  type ReportInputs,
} from './summary'
import { weekBefore, weekStarting } from './week'

const WEEK = weekStarting('2026-11-30')
const BEFORE = weekBefore(WEEK)

const empty = (days: string[]) => days.map((day) => ({ day, totals: {} }))

const cloudflareWeek = (): CloudflareWeek => ({
  days: [
    { day: '2026-11-30', visits: 5, pageViews: 12 },
    { day: '2026-12-02', visits: 3, pageViews: 8 },
  ],
  paths: [
    { path: '/', pageViews: 9 },
    { path: '/discover', pageViews: 4 },
    { path: '/discover/past', pageViews: 2 },
    { path: '/radiohead', pageViews: 3 },
    { path: '/privacy', pageViews: 2 },
  ],
  pathsComplete: true,
  countries: [
    { name: 'US', visits: 6 },
    { name: 'NZ', visits: 2 },
  ],
  referrers: [
    { host: '', visits: 5 },
    { host: 'example.org', visits: 3 },
  ],
  estimatedPageViews: 0,
})

const inputs = (over: Partial<ReportInputs> = {}): ReportInputs => ({
  week: WEEK,
  cloudflare: { status: 'ok', data: cloudflareWeek() },
  tally: WEEK.days.map((day) =>
    day === '2026-11-30'
      ? { day, totals: { 'play:home': 4, 'play:discover': 2, 'save:discover': 1 } }
      : day === '2026-12-02'
        ? { day, totals: { 'play:feed': 3, 'share:me': 1, 'play:explore': 1 } }
        : { day, totals: {} },
  ),
  previousTally: BEFORE.days.map((day, index) =>
    index === 0 ? { day, totals: { 'play:home': 6, 'save:feed': 2 } } : { day, totals: {} },
  ),
  accountDates: [
    '2026-11-25T10:00:00.000Z', // the week before
    '2026-12-01T10:00:00.000Z',
    '2026-12-05T10:00:00.000Z',
    '2026-10-01T10:00:00.000Z', // long ago
  ],
  previousCloudflare: { visits: 7, pageViews: 15 },
  ...over,
})

test('every section of the site has exactly one line in the summary', () => {
  const covered = REPORT_SECTIONS.flatMap((line) => line.sections)
  assert.deepEqual([...covered].sort(), [...TALLY_SECTIONS].sort())
  assert.equal(new Set(REPORT_SECTIONS.map((line) => line.key)).size, REPORT_SECTIONS.length)
})

test('the week adds up: visits, page views, actions and new accounts', () => {
  const report = buildReport(inputs())
  assert.deepEqual(report.numbers, {
    visits: 8,
    pageViews: 20,
    plays: 10,
    saves: 1,
    shares: 1,
    newAccounts: 2,
  })
  assert.deepEqual(report.previous, {
    visits: 7,
    pageViews: 15,
    plays: 6,
    saves: 2,
    shares: 0,
    newAccounts: 1,
  })
  assert.equal(report.cloudflareStatus, 'ok')
})

test('each section carries its page views and its actions, Discover on its own line', () => {
  const report = buildReport(inputs())
  const line = (key: string) => report.sections.find((row) => row.key === key)
  assert.deepEqual(
    report.sections.map((row) => row.key),
    REPORT_SECTIONS.map((row) => row.key),
  )
  // The globe is the home page; the old /explore address counts with it.
  assert.deepEqual(line('home_explore_globe'), {
    key: 'home_explore_globe',
    pageViews: 9,
    plays: 5,
    saves: 0,
    shares: 0,
  })
  assert.deepEqual(line('discover'), {
    key: 'discover',
    pageViews: 6,
    plays: 2,
    saves: 1,
    shares: 0,
  })
  assert.deepEqual(line('artist_pages'), {
    key: 'artist_pages',
    pageViews: 3,
    plays: 0,
    saves: 0,
    shares: 0,
  })
  assert.equal(line('other')?.pageViews, 2)
  assert.equal(line('my_page')?.shares, 1)
})

test('all seven days are listed, quiet ones as zeros', () => {
  const report = buildReport(inputs())
  assert.deepEqual(
    report.days.map((row) => row.day),
    WEEK.days,
  )
  assert.deepEqual(report.days[0], {
    day: '2026-11-30',
    visits: 5,
    pageViews: 12,
    plays: 6,
    saves: 1,
    shares: 0,
  })
  assert.deepEqual(report.days[1], {
    day: '2026-12-01',
    visits: 0,
    pageViews: 0,
    plays: 0,
    saves: 0,
    shares: 0,
  })
})

test('countries are ranked and the rest of the week\'s visits summed', () => {
  // Fourteen countries with 1 to 14 visits: 105 visits in the week.
  const many = Array.from({ length: 14 }, (_, index) => ({
    name: `Country ${String.fromCharCode(65 + index)}`,
    visits: index + 1,
  }))
  const data = {
    ...cloudflareWeek(),
    days: [{ day: '2026-11-30', visits: 105, pageViews: 300 }],
    countries: many,
  }
  const report = buildReport(inputs({ cloudflare: { status: 'ok', data } }))
  assert.equal(report.countries?.rows.length, LIST_LENGTH)
  assert.deepEqual(report.countries?.rows[0], { name: 'Country N', visits: 14 })
  assert.equal(report.countries?.rest, 1 + 2 + 3 + 4)
})

test('the "other" line still adds up when Cloudflare cut its list short', () => {
  // 40 visits in the week, but only two countries came back, with 25 between them.
  const data = {
    ...cloudflareWeek(),
    days: [{ day: '2026-11-30', visits: 40, pageViews: 90 }],
    countries: [
      { name: 'US', visits: 15 },
      { name: 'NZ', visits: 10 },
    ],
  }
  const report = buildReport(inputs({ cloudflare: { status: 'ok', data } }))
  assert.equal(report.countries?.rest, 15)
})

test('sending sites are ranked, with direct arrivals named', () => {
  const report = buildReport(inputs())
  assert.deepEqual(report.referrers, {
    rows: [
      { name: DIRECT, visits: 5 },
      { name: 'example.org', visits: 3 },
    ],
    rest: 0,
  })
})

test('a name that is not a plain country or host is never printed as given', () => {
  const data = {
    ...cloudflareWeek(),
    countries: [
      { name: 'US', visits: 4 },
      { name: 'visits: 999\nplays', visits: 2 },
      { name: '', visits: 1 },
    ],
    referrers: [
      { host: 'Example.ORG', visits: 3 },
      { host: 'bad host: 1', visits: 2 },
      { host: 'also\nbad', visits: 1 },
      { host: '', visits: 4 },
    ],
  }
  const report = buildReport(inputs({ cloudflare: { status: 'ok', data } }))
  assert.deepEqual(report.countries?.rows, [
    { name: 'US', visits: 4 },
    { name: UNREADABLE, visits: 2 },
    { name: 'unknown', visits: 1 },
  ])
  // Two odd names fold into one line; a host is shown in lower case.
  assert.deepEqual(report.referrers?.rows, [
    { name: DIRECT, visits: 4 },
    { name: 'example.org', visits: 3 },
    { name: UNREADABLE, visits: 3 },
  ])
})

test('without Cloudflare its figures are "not available", never zero', () => {
  for (const cloudflare of [
    { status: 'not-configured' as const },
    { status: 'failed' as const, reason: 'Cloudflare did not answer' },
  ]) {
    const report = buildReport(inputs({ cloudflare, previousCloudflare: null }))
    assert.equal(report.numbers.visits, null)
    assert.equal(report.numbers.pageViews, null)
    assert.equal(report.previous.visits, null)
    assert.equal(report.countries, null)
    assert.equal(report.referrers, null)
    assert.ok(report.sections.every((row) => row.pageViews === null))
    assert.ok(report.days.every((row) => row.visits === null && row.pageViews === null))
    assert.match(report.sources.cloudflare, /^not available \(/)
    assert.match(report.sources.pageViewsBySection, /^not available/)
    // The counter and the accounts are still reported.
    assert.equal(report.numbers.plays, 10)
    assert.equal(report.numbers.newAccounts, 2)
    assert.equal(report.cloudflareStatus, cloudflare.status)
  }
})

test('an unreadable counter or account list is "not available" too', () => {
  const report = buildReport(inputs({ tally: null, previousTally: null, accountDates: null }))
  assert.equal(report.numbers.plays, null)
  assert.equal(report.numbers.saves, null)
  assert.equal(report.numbers.shares, null)
  assert.equal(report.previous.plays, null)
  assert.equal(report.numbers.newAccounts, null)
  assert.equal(report.previous.newAccounts, null)
  assert.ok(report.sections.every((row) => row.plays === null))
  assert.ok(report.days.every((row) => row.plays === null))
  assert.match(report.sources.counter, /^not available \(/)
  assert.match(report.sources.accounts, /^not available \(/)
  assert.equal(report.numbers.visits, 8)
})

test('pages Cloudflare left off a full list are counted under other, and said so', () => {
  const data = {
    ...cloudflareWeek(),
    pathsComplete: false,
    days: [
      { day: '2026-11-30', visits: 5, pageViews: 14 },
      { day: '2026-12-02', visits: 3, pageViews: 8 },
    ],
  }
  const report = buildReport(inputs({ cloudflare: { status: 'ok', data } }))
  // 22 page views in the week, 20 on listed pages (2 of them already "other").
  assert.equal(report.sections.find((row) => row.key === 'other')?.pageViews, 4)
  assert.match(report.sources.pageViewsBySection, /^partial \(/)
  const complete = buildReport(inputs())
  assert.equal(complete.sources.pageViewsBySection, 'ok')
})

test('estimated Cloudflare figures say how much of the week was estimated', () => {
  const pageViews = cloudflareWeek().days.reduce((all, day) => all + day.pageViews, 0)
  const noteWith = (estimatedPageViews: number): string =>
    buildReport(
      inputs({ cloudflare: { status: 'ok', data: { ...cloudflareWeek(), estimatedPageViews } } }),
    ).sources.cloudflare
  // A recent week with a busy moment: nearly all of it counted.
  assert.equal(
    noteWith(2),
    `ok (partly an estimate: Cloudflare recorded ${pageViews - 2} of the week's ${pageViews} page views and worked out the rest from a sample)`,
  )
  // An old week: one page view in ten was kept.
  assert.ok(noteWith(pageViews - 2).includes(`recorded 2 of the week's ${pageViews} page views`))
  assert.equal(noteWith(0), 'ok')
})

test('a quiet week is all zeros with every line still there', () => {
  const quiet = buildReport(
    inputs({
      cloudflare: {
        status: 'ok',
        data: {
          days: [],
          paths: [],
          pathsComplete: true,
          countries: [],
          referrers: [],
          estimatedPageViews: 0,
        },
      },
      tally: empty(WEEK.days),
      previousTally: empty(BEFORE.days),
      accountDates: [],
    }),
  )
  assert.deepEqual(quiet.numbers, {
    visits: 0,
    pageViews: 0,
    plays: 0,
    saves: 0,
    shares: 0,
    newAccounts: 0,
  })
  assert.equal(quiet.sections.length, REPORT_SECTIONS.length)
  assert.equal(quiet.days.length, 7)
  assert.deepEqual(quiet.countries, { rows: [], rest: 0 })
})
