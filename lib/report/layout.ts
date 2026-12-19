/**
 * The weekly summary as plain text, laid out the same way every week so
 * a reader — a person or an assistant — always finds each figure on the
 * same line under the same label. Every line is always present: a quiet
 * week shows zeros, and a source that could not be read shows "not
 * available". Change the layout only together with REPORT_FORMAT. Pure.
 */
import { REFERRER_LIMIT } from './cloudflare'
import { knownSiteName } from './knownSites'
import {
  DIRECT,
  LIST_LENGTH,
  type RankedList,
  type SiteList,
  type WeeklyReport,
} from './summary'
import type { ReportWeek } from './week'

/**
 * Goes up whenever a line is added, removed, renamed or moved.
 * 2 (Dec 19, 2026): a sending site is a plain label, never an address;
 * other_sites became other_known_sites, and unlisted_sites_visits,
 * unlisted_sites and visits_not_sorted_by_site were added.
 */
export const REPORT_FORMAT = 2
/** The UTC day the counter began filing Discover under its own section. */
export const DISCOVER_LINE_SINCE = '2026-12-04'

const NOT_AVAILABLE = 'not available'
/** Stands in for a sending site that is not a known label, should one ever reach this file. */
const UNNAMED_SITE_LABEL = 'unnamed_site'
const COUNTRIES_HEADING = `COUNTRIES (visits, most first, up to ${LIST_LENGTH})`
const SITES_HEADING = `SITES THAT SENT VISITORS (visits, most first, up to ${LIST_LENGTH}, known sites only)`

const NOTES = [
  'A visit is an arrival from another site or by a direct link. It is not a count of unique people.',
  'Visits, page views, countries and sending sites come from Cloudflare Web Analytics, with the bots it recognises left out.',
  "A sending site is named only when it is on Ear Clef's own list of well-known sites, and then by a plain label, never by its address. All other sites are never named: unlisted_sites is how many of them there were and unlisted_sites_visits how many visits they sent. Some are junk sites that fake visits; some are only small. Their names can be seen in Cloudflare's dashboard.",
  `visits_not_sorted_by_site is visits Cloudflare counted in the week and listed under no site: it lists only its ${REFERRER_LIMIT} busiest sending sites. When it is above 0, the two unlisted figures are the least they can be.`,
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

/**
 * The sites list, the two counts of the sites that are never named,
 * and the visits listed under no site. No line here can hold an
 * address: a row's name is a label from lib/report/knownSites.ts.
 */
function siteLines(sites: SiteList | null): string[] {
  const labelled = sites && {
    ...sites,
    rows: sites.rows.map((row) => ({
      ...row,
      name:
        row.name === DIRECT || knownSiteName(row.name) !== null ? row.name : UNNAMED_SITE_LABEL,
    })),
  }
  return [
    ...listLines(labelled, 'other_known_sites'),
    `unlisted_sites_visits: ${show(sites ? sites.unlisted.visits : null)}`,
    `unlisted_sites: ${show(sites ? sites.unlisted.sites : null)}`,
    `visits_not_sorted_by_site: ${show(sites ? sites.unsorted : null)}`,
  ]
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
    ...siteLines(report.sites),
    '',
    'NOTES',
    ...NOTES.map((note) => `- ${note}`),
  ]
  return { subject: reportSubject(week), text: `${lines.join('\n')}\n` }
}
