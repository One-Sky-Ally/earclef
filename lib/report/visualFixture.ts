/**
 * Made-up weeks for the tests of the email's visual version
 * (lib/report/visual.ts) and for looking at it in a browser
 * (scripts/preview-weekly-email.mjs). No real figures.
 */
import type { DayTotals } from '../tally/counts'
import type { CloudflareWeek } from './cloudflare'
import { buildReport, type ReportInputs, type TallyDays, type WeeklyReport } from './summary'
import { weekBefore, weekStarting } from './week'

export const SAMPLE_WEEK = weekStarting('2026-11-23')

/** The counter's totals for each day of a week; a day not named counted nothing. */
const countedOn = (days: readonly string[], counted: Record<string, DayTotals>): TallyDays =>
  days.map((day) => ({ day, totals: counted[day] ?? {} }))

const quietDays = (days: readonly string[]): TallyDays => countedOn(days, {})

/** An ordinary week's 19 visits, as sent by these sites. */
const ordinaryWeek = (referrers: CloudflareWeek['referrers']): ReportInputs => ({
    week: SAMPLE_WEEK,
    cloudflare: {
      status: 'ok',
      data: {
        days: [
          { day: '2026-11-23', visits: 6, pageViews: 14 },
          { day: '2026-11-24', visits: 11, pageViews: 40 },
          { day: '2026-11-26', visits: 2, pageViews: 3 },
        ],
        paths: [
          { path: '/', pageViews: 30 },
          { path: '/feed', pageViews: 12 },
          { path: '/discover', pageViews: 5 },
          { path: '/artists', pageViews: 4 },
          { path: '/me', pageViews: 3 },
          { path: '/radiohead', pageViews: 2 },
          { path: '/privacy', pageViews: 1 },
        ],
        pathsComplete: true,
        countries: [
          { name: 'US', visits: 15 },
          { name: 'GB', visits: 4 },
        ],
        referrers,
        estimatedPageViews: 0,
      },
    },
    tally: countedOn(SAMPLE_WEEK.days, {
      '2026-11-23': { 'play:home': 3, 'play:feed': 7 },
      '2026-11-24': { 'play:artists': 3, 'save:artists': 1, 'play:home': 32, 'play:feed': 4 },
      '2026-11-26': { 'share:me': 1 },
    }),
    previousTally: countedOn(weekBefore(SAMPLE_WEEK).days, {
      '2026-11-16': { 'play:home': 60, 'save:home': 1 },
    }),
    accountDates: ['2026-11-24T18:00:00.000Z'],
    previousCloudflare: null,
})

/** An ordinary week: every source read, a few countries, visits sent by a known site. */
export const sampleReport = (): WeeklyReport =>
  buildReport(
    ordinaryWeek([
      { host: '', visits: 14 },
      { host: 'www.google.com', visits: 5 },
    ]),
  )

/** The same week with most of its visits claimed by sites nobody knows: the junk the email must never name. */
export const junkReport = (): WeeklyReport =>
  buildReport(
    ordinaryWeek([
      { host: '', visits: 5 },
      { host: 'www.google.com', visits: 2 },
      { host: 'junk-site.example', visits: 9 },
      { host: 'another-junk.example', visits: 2 },
      { host: 'third.junk.example', visits: 1 },
    ]),
  )

/** A week when nothing could be read. */
export const downReport = (): WeeklyReport =>
  buildReport({
    week: SAMPLE_WEEK,
    cloudflare: { status: 'failed', reason: 'Cloudflare did not answer' },
    tally: null,
    previousTally: null,
    accountDates: null,
    previousCloudflare: null,
  })

/** A week when Cloudflare did not answer but the site's own counter and accounts were read. */
export const counterOnlyReport = (): WeeklyReport =>
  buildReport({
    week: SAMPLE_WEEK,
    cloudflare: { status: 'failed', reason: 'Cloudflare did not answer' },
    tally: countedOn(SAMPLE_WEEK.days, {
      '2026-11-23': { 'play:home': 3, 'play:feed': 7 },
      '2026-11-26': { 'share:me': 1 },
    }),
    previousTally: quietDays(weekBefore(SAMPLE_WEEK).days),
    accountDates: [],
    previousCloudflare: { visits: 19, pageViews: 57 },
  })

/** A week with no visitors at all. */
export const quietReport = (): WeeklyReport =>
  buildReport({
    week: SAMPLE_WEEK,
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
    tally: quietDays(SAMPLE_WEEK.days),
    previousTally: quietDays(weekBefore(SAMPLE_WEEK).days),
    accountDates: [],
    previousCloudflare: { visits: 19, pageViews: 57 },
  })

const BUSY_DAY: DayTotals = { 'play:home': 15300, 'play:discover': 4200, 'save:feed': 1210, 'share:me': 340 }
const BUSY_COUNTRIES = ['US', 'GB', 'DE', 'FR', 'JP', 'BR', 'IN', 'CA', 'AU', 'MX', 'PL', 'TR']
/** Twelve known sites, two more than the summary names. */
const BUSY_SITES = [
  'www.google.com',
  'www.bing.com',
  'duckduckgo.com',
  'l.facebook.com',
  'l.instagram.com',
  't.co',
  'www.reddit.com',
  'www.youtube.com',
  'some-artist.bandcamp.com',
  'musicbrainz.org',
  'en.wikipedia.org',
  'github.com',
]

/** A far busier week than the site has seen: long lists and long figures. */
export const busyReport = (): WeeklyReport =>
  buildReport({
    week: SAMPLE_WEEK,
    cloudflare: {
      status: 'ok',
      data: {
        days: SAMPLE_WEEK.days.map((day, index) => ({
          day,
          visits: 41000 + index * 3100,
          pageViews: 128000 + index * 9400,
        })),
        paths: [
          { path: '/', pageViews: 600000 },
          { path: '/feed', pageViews: 250000 },
          { path: '/discover', pageViews: 180000 },
          { path: '/on-this-day', pageViews: 63400 },
        ],
        pathsComplete: true,
        countries: BUSY_COUNTRIES.map((name, index) => ({ name, visits: 30000 - index * 2000 })),
        referrers: [
          ...BUSY_SITES.map((host, index) => ({ host, visits: 30000 - index * 2000 })),
          { host: 'a-rather-long-junk-site-name.example.org', visits: 40000 },
          { host: 'another-junk.example', visits: 2100 },
        ],
        // 18 of 180 recorded, as an older week reads.
        estimatedPageViews: 900000,
      },
    },
    tally: SAMPLE_WEEK.days.map((day) => ({ day, totals: BUSY_DAY })),
    previousTally: quietDays(weekBefore(SAMPLE_WEEK).days),
    accountDates: [],
    previousCloudflare: { visits: 300000, pageViews: 1000000 },
  })
