/**
 * The weekly summary as plain text, laid out the same way every week so
 * a reader — a person or an assistant — always finds each figure on the
 * same line under the same label. Every line is always present: a quiet
 * week shows zeros, and a source that could not be read shows "not
 * available". Change the layout only together with REPORT_FORMAT. Pure.
 */
import type { RankedList, WeeklyReport } from './summary'
import type { ReportWeek } from './week'

/** Goes up whenever a line is added, removed, renamed or moved. */
export const REPORT_FORMAT = 1
/** The UTC day the counter began filing Discover under its own section. */
export const DISCOVER_LINE_SINCE = '2026-12-04'

const NOT_AVAILABLE = 'not available'
const COUNTRIES_HEADING = `COUNTRIES (visits, most first, up to 10)`
const SITES_HEADING = `SITES THAT SENT VISITORS (visits, most first, up to 10)`

const NOTES = [
  'A visit is an arrival from another site or by a direct link. It is not a count of unique people.',
  'Visits, page views, countries and sending sites come from Cloudflare Web Analytics, with the bots it recognises left out.',
  "Plays, saves and shares come from Ear Clef's own anonymous counter. Browsers that send Global Privacy Control or Do Not Track are not counted, so these are minimums.",
  'new_accounts is a count of accounts created in the week and nothing else.',
  `The previous week's visits and page views are the figures that week's summary reported; "${NOT_AVAILABLE}" means no summary was stored for it.`,
  `Discover has had its own line since ${DISCOVER_LINE_SINCE}. Before that its plays were counted inside artist_pages.`,
  `"${NOT_AVAILABLE}" means a source could not be read. It never means zero.`,
  'Days run on UTC.',
]

const show = (value: number | null): string => (value === null ? NOT_AVAILABLE : String(value))

const across = (...values: (number | null)[]): string => values.map(show).join(' / ')

/** Up to ten names, then the "other" line — which is always there, so a reader can count on it. */
function listLines(list: RankedList | null, restLabel: string): string[] {
  if (!list) return [NOT_AVAILABLE, `${restLabel}: ${NOT_AVAILABLE}`]
  const rows = list.rows.map((row) => `${row.name}: ${row.visits}`)
  return [...(rows.length > 0 ? rows : ['none']), `${restLabel}: ${list.rest}`]
}

export function reportSubject(week: ReportWeek): string {
  return `Ear Clef weekly summary: ${week.start} to ${week.end}`
}

export function renderReport(report: WeeklyReport): { subject: string; text: string } {
  const { week, numbers, previous, sources } = report
  const lines = [
    'EAR CLEF WEEKLY SUMMARY',
    `format: ${REPORT_FORMAT}`,
    `week: ${week.start} to ${week.end} (Monday to Sunday, UTC)`,
    '',
    'SOURCES',
    `cloudflare: ${sources.cloudflare}`,
    `counter: ${sources.counter}`,
    `accounts: ${sources.accounts}`,
    `page_views_by_section: ${sources.pageViewsBySection}`,
    '',
    'VISITS',
    `visits: ${show(numbers.visits)}`,
    `page_views: ${show(numbers.pageViews)}`,
    `visits_previous_week: ${show(previous.visits)}`,
    `page_views_previous_week: ${show(previous.pageViews)}`,
    '',
    'ACTIONS',
    `plays: ${show(numbers.plays)}`,
    `saves: ${show(numbers.saves)}`,
    `shares: ${show(numbers.shares)}`,
    `plays_previous_week: ${show(previous.plays)}`,
    `saves_previous_week: ${show(previous.saves)}`,
    `shares_previous_week: ${show(previous.shares)}`,
    '',
    'ACCOUNTS',
    `new_accounts: ${show(numbers.newAccounts)}`,
    `new_accounts_previous_week: ${show(previous.newAccounts)}`,
    '',
    'BY SECTION (page views / plays / saves / shares)',
    ...report.sections.map(
      (row) => `${row.key}: ${across(row.pageViews, row.plays, row.saves, row.shares)}`,
    ),
    '',
    'BY DAY (visits / page views / plays / saves / shares)',
    ...report.days.map(
      (row) => `${row.day}: ${across(row.visits, row.pageViews, row.plays, row.saves, row.shares)}`,
    ),
    '',
    COUNTRIES_HEADING,
    ...listLines(report.countries, 'other_countries'),
    '',
    SITES_HEADING,
    ...listLines(report.referrers, 'other_sites'),
    '',
    'NOTES',
    ...NOTES.map((note) => `- ${note}`),
  ]
  return { subject: reportSubject(week), text: `${lines.join('\n')}\n` }
}
