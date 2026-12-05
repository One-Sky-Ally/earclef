import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderReport, reportSubject } from './layout'
import { REPORT_SECTIONS, buildReport, type WeeklyReport } from './summary'
import { weekBefore, weekStarting } from './week'

const WEEK = weekStarting('2026-11-23')

/** The real counter totals for Nov 23–29, 2026, with made-up Cloudflare figures. */
const fullReport = (): WeeklyReport =>
  buildReport({
    week: WEEK,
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
        referrers: [
          { host: '', visits: 14 },
          { host: 'example.org', visits: 5 },
        ],
        estimatedPageViews: 0,
      },
    },
    tally: WEEK.days.map((day) => ({
      day,
      totals:
        day === '2026-11-23'
          ? { 'play:home': 3, 'play:feed': 7 }
          : day === '2026-11-24'
            ? {
                'play:artists': 3,
                'save:artists': 1,
                'play:other': 8,
                'play:home': 24,
                'play:feed': 4,
              }
            : day === '2026-11-26'
              ? { 'share:me': 1 }
              : {},
    })),
    previousTally: weekBefore(WEEK).days.map((day) => ({ day, totals: {} })),
    accountDates: ['2026-11-24T18:00:00.000Z'],
    previousCloudflare: null,
  })

const EXPECTED = `EAR CLEF WEEKLY SUMMARY
format: 1
week: 2026-11-23 to 2026-11-29 (Monday to Sunday, UTC)

SOURCES
cloudflare: ok
counter: ok
accounts: ok
page_views_by_section: ok

VISITS
visits: 19
page_views: 57
visits_previous_week: not available
page_views_previous_week: not available

ACTIONS
plays: 49
saves: 1
shares: 1
plays_previous_week: 0
saves_previous_week: 0
shares_previous_week: 0

ACCOUNTS
new_accounts: 1
new_accounts_previous_week: 0

BY SECTION (page views / plays / saves / shares)
home_explore_globe: 30 / 27 / 0 / 0
discover: 5 / 0 / 0 / 0
feed: 12 / 11 / 0 / 0
on_this_day: 0 / 0 / 0 / 0
artist_pages: 2 / 0 / 0 / 0
archive_artist_pages: 0 / 0 / 0 / 0
cultures: 0 / 0 / 0 / 0
artists_list: 4 / 3 / 1 / 0
my_page: 3 / 0 / 0 / 1
shared_taste_maps: 0 / 0 / 0 / 0
other: 1 / 8 / 0 / 0

BY DAY (visits / page views / plays / saves / shares)
2026-11-23: 6 / 14 / 10 / 0 / 0
2026-11-24: 11 / 40 / 39 / 1 / 0
2026-11-25: 0 / 0 / 0 / 0 / 0
2026-11-26: 2 / 3 / 0 / 0 / 1
2026-11-27: 0 / 0 / 0 / 0 / 0
2026-11-28: 0 / 0 / 0 / 0 / 0
2026-11-29: 0 / 0 / 0 / 0 / 0

COUNTRIES (visits, most first, up to 10)
US: 15
GB: 4
other_countries: 0

SITES THAT SENT VISITORS (visits, most first, up to 10)
direct_or_unknown: 14
example.org: 5
other_sites: 0

NOTES
- A visit is an arrival from another site or by a direct link. It is not a count of unique people.
- Visits, page views, countries and sending sites come from Cloudflare Web Analytics, with the bots it recognises left out.
- Plays, saves and shares come from Ear Clef's own anonymous counter. Browsers that send Global Privacy Control or Do Not Track are not counted, so these are minimums.
- new_accounts is a count of accounts created in the week and nothing else.
- The previous week's visits and page views are the figures that week's summary reported; "not available" means no summary was stored for it.
- Discover has had its own line since 2026-12-04. Before that its plays were counted inside artist_pages.
- "not available" means a source could not be read. It never means zero.
- Days run on UTC.
`

test('the subject names the week', () => {
  assert.equal(reportSubject(WEEK), 'Ear Clef weekly summary: 2026-11-23 to 2026-11-29')
  assert.equal(renderReport(fullReport()).subject, reportSubject(WEEK))
})

test('the summary reads exactly like this', () => {
  assert.equal(renderReport(fullReport()).text, EXPECTED)
})

/** The lines that must be identical in place and label every week. */
const fixedShape = (text: string): string[] => {
  const lines = text.split('\n')
  const upTo = lines.indexOf('COUNTRIES (visits, most first, up to 10)')
  const sitesAt = lines.indexOf('SITES THAT SENT VISITORS (visits, most first, up to 10)')
  const notesAt = lines.indexOf('NOTES')
  const label = (line: string) => (line.includes(': ') ? line.slice(0, line.indexOf(': ')) : line)
  // The two lists hold up to ten names; each always ends with its "other" line.
  return [
    ...lines.slice(0, upTo + 1).map(label),
    label(lines[sitesAt - 2]),
    ...lines.slice(sitesAt - 1, sitesAt + 1),
    label(lines[notesAt - 2]),
    ...lines.slice(notesAt - 1),
  ]
}

test('the layout is the same when every source is down', () => {
  const down = buildReport({
    week: weekStarting('2027-01-04'),
    cloudflare: { status: 'failed', reason: 'Cloudflare did not answer' },
    tally: null,
    previousTally: null,
    accountDates: null,
    previousCloudflare: null,
  })
  const text = renderReport(down).text
  // Same headings and labels in the same places; only dates and values differ.
  const dateless = (lines: string[]) =>
    lines.map((line) => line.replace(/^\d{4}-\d{2}-\d{2}$/, 'DAY'))
  assert.deepEqual(dateless(fixedShape(text)), dateless(fixedShape(EXPECTED)))
  assert.ok(text.includes('visits: not available\n'))
  assert.ok(text.includes('plays: not available\n'))
  assert.ok(text.includes('new_accounts: not available\n'))
  assert.ok(text.includes('home_explore_globe: not available / not available / not available / not available\n'))
  assert.ok(text.includes('cloudflare: not available (Cloudflare did not answer)\n'))
  assert.ok(
    text.includes(
      'COUNTRIES (visits, most first, up to 10)\nnot available\nother_countries: not available\n',
    ),
  )
  assert.ok(
    text.includes(
      'SITES THAT SENT VISITORS (visits, most first, up to 10)\nnot available\nother_sites: not available\n',
    ),
  )
})

test('a week with no visits still shows every line, and "none" for the lists', () => {
  const quiet = buildReport({
    week: WEEK,
    cloudflare: {
      status: 'ok',
      data: { days: [], paths: [], pathsComplete: true, countries: [], referrers: [], estimatedPageViews: 0 },
    },
    tally: WEEK.days.map((day) => ({ day, totals: {} })),
    previousTally: weekBefore(WEEK).days.map((day) => ({ day, totals: {} })),
    accountDates: [],
    previousCloudflare: { visits: 19, pageViews: 57 },
  })
  const text = renderReport(quiet).text
  assert.ok(text.includes('visits: 0\n'))
  assert.ok(text.includes('visits_previous_week: 19\n'))
  assert.ok(text.includes('COUNTRIES (visits, most first, up to 10)\nnone\nother_countries: 0\n'))
  assert.ok(text.includes('SITES THAT SENT VISITORS (visits, most first, up to 10)\nnone\nother_sites: 0\n'))
  for (const line of REPORT_SECTIONS) assert.ok(text.includes(`\n${line.key}: 0 / 0 / 0 / 0\n`))
})

test('nothing that could name a person or a page is in the summary', () => {
  const text = renderReport(fullReport()).text
  assert.ok(!text.includes('@'))
  assert.ok(!text.includes('/radiohead'))
  assert.ok(!text.includes('/privacy'))
})
