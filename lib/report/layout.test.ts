import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REPORT_FORMAT, renderReport, reportSubject } from './layout'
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
          { host: 'www.google.com', visits: 3 },
          { host: 'example.org', visits: 2 },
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
format: 2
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

SITES THAT SENT VISITORS (visits, most first, up to 10, known sites only)
direct_or_unknown: 14
google: 3
other_known_sites: 0
unlisted_sites_visits: 2
unlisted_sites: 1
visits_not_sorted_by_site: 0

NOTES
- A visit is an arrival from another site or by a direct link. It is not a count of unique people.
- Visits, page views, countries and sending sites come from Cloudflare Web Analytics, with the bots it recognises left out.
- A sending site is named only when it is on Ear Clef's own list of well-known sites, and then by a plain label, never by its address. All other sites are never named: unlisted_sites is how many of them there were and unlisted_sites_visits how many visits they sent. Some are junk sites that fake visits; some are only small. Their names can be seen in Cloudflare's dashboard.
- visits_not_sorted_by_site is visits Cloudflare counted in the week and listed under no site: it lists only its 500 busiest sending sites. When it is above 0, the two unlisted figures are the least they can be.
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
  const sitesAt = lines.indexOf('SITES THAT SENT VISITORS (visits, most first, up to 10, known sites only)')
  const notesAt = lines.indexOf('NOTES')
  const label = (line: string) => (line.includes(': ') ? line.slice(0, line.indexOf(': ')) : line)
  // The two lists hold up to ten names. Countries always end with their "other" line,
  // sites with theirs, the two counts of unlisted sites and the visits sorted under no site.
  return [
    ...lines.slice(0, upTo + 1).map(label),
    label(lines[sitesAt - 2]),
    ...lines.slice(sitesAt - 1, sitesAt + 1),
    ...lines.slice(notesAt - 5, notesAt - 1).map(label),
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
      'SITES THAT SENT VISITORS (visits, most first, up to 10, known sites only)\nnot available\nother_known_sites: not available\nunlisted_sites_visits: not available\nunlisted_sites: not available\nvisits_not_sorted_by_site: not available\n',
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
  assert.ok(
    text.includes(
      'SITES THAT SENT VISITORS (visits, most first, up to 10, known sites only)\nnone\nother_known_sites: 0\nunlisted_sites_visits: 0\nunlisted_sites: 0\nvisits_not_sorted_by_site: 0\n',
    ),
  )
  for (const line of REPORT_SECTIONS) assert.ok(text.includes(`\n${line.key}: 0 / 0 / 0 / 0\n`))
})

test('nothing that could name a person or a page is in the summary', () => {
  const text = renderReport(fullReport()).text
  assert.ok(!text.includes('@'))
  assert.ok(!text.includes('/radiohead'))
  assert.ok(!text.includes('/privacy'))
})

/** Anything a mail program or a security tool could take for a web address. */
const LOOKS_LIKE_AN_ADDRESS = /[a-z0-9-]+\.[a-z]{2,}|:\/\/|www\./i

test('no address of any site is in the summary, whatever the sending sites were called', () => {
  const report = buildReport({
    week: WEEK,
    tally: WEEK.days.map((day) => ({ day, totals: {} })),
    previousTally: weekBefore(WEEK).days.map((day) => ({ day, totals: {} })),
    accountDates: [],
    previousCloudflare: null,
    cloudflare: {
      status: 'ok',
      data: {
        days: [{ day: WEEK.days[0], visits: 30, pageViews: 60 }],
        paths: [{ path: '/', pageViews: 60 }],
        pathsComplete: true,
        countries: [
          { name: 'US', visits: 29 },
          { name: 'evil.example', visits: 1 },
        ],
        referrers: [
          { host: '', visits: 9 },
          { host: 'www.google.com', visits: 4 },
          { host: 'l.instagram.com', visits: 3 },
          { host: 'com.google.android.gm', visits: 2 },
          { host: 'last.fm', visits: 2 },
          { host: 'junk-site.example', visits: 4 },
          { host: 'www.junk-site.example', visits: 3 },
          { host: 'http://evil.example/path', visits: 1 },
          { host: '203.0.113.9', visits: 1 },
          { host: 'xn--80ak6aa92e.com', visits: 1 },
        ],
        estimatedPageViews: 0,
      },
    },
  })
  const { subject, text } = renderReport(report)
  for (const written of [subject, text]) {
    assert.equal(LOOKS_LIKE_AN_ADDRESS.exec(written)?.[0], undefined)
  }
  assert.ok(text.includes('\ngoogle: 4\ninstagram: 3\ngmail: 2\nlast_fm: 2\n'), text)
  assert.ok(
    text.includes('\nunlisted_sites_visits: 10\nunlisted_sites: 5\nvisits_not_sorted_by_site: 0\n'),
    text,
  )
})

test('the layout that is promised week after week has a number, and this one is 2', () => {
  // Format 2 (Dec 19, 2026): sending sites by plain label, unlisted sites as two counts.
  assert.equal(REPORT_FORMAT, 2)
})

test('a sending site that is not a known label is never printed as it came', () => {
  // The summary only ever hands over labels; this is the layout's own last check.
  const report: WeeklyReport = {
    ...fullReport(),
    sites: {
      rows: [
        { name: 'direct_or_unknown', visits: 4 },
        { name: 'evil.example', visits: 3 },
        { name: 'constructor', visits: 2 },
      ],
      rest: 0,
      unlisted: { visits: 0, sites: 0 },
      unsorted: 0,
    },
  }
  const { text } = renderReport(report)
  assert.ok(text.includes('\ndirect_or_unknown: 4\nunnamed_site: 3\nunnamed_site: 2\nother_known_sites: 0\n'), text)
  assert.ok(!text.includes('evil'))
  assert.ok(!text.includes('constructor'))
})

test('visits Cloudflare listed under no site have a line of their own', () => {
  const report: WeeklyReport = {
    ...fullReport(),
    sites: {
      rows: [{ name: 'google', visits: 300 }],
      rest: 0,
      unlisted: { visits: 499, sites: 499 },
      unsorted: 1201,
    },
  }
  const { text } = renderReport(report)
  assert.ok(
    text.includes(
      '\ngoogle: 300\nother_known_sites: 0\nunlisted_sites_visits: 499\nunlisted_sites: 499\nvisits_not_sorted_by_site: 1201\n',
    ),
    text,
  )
})
