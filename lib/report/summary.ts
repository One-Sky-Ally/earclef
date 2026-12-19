/**
 * The weekly summary's numbers, worked out from three sources that hold
 * totals only: Cloudflare Web Analytics (visits, page views, countries,
 * sending sites), the site's own anonymous counter (plays, saves,
 * shares — lib/tally) and a count of accounts created in the week.
 * A source that could not be read gives null — shown as "not
 * available", never as zero. Pure; lib/report/layout.ts writes it out.
 *
 * No site's address leaves this file: a sending site becomes the plain
 * label of a known site, or one more in the count of unlisted ones
 * (lib/report/knownSites.ts says why).
 */
import {
  sectionOf,
  sumDays,
  type DayTotals,
  type TallyKind,
  type TallySection,
} from '../tally/counts'
import { countCreatedIn } from './accounts'
import { PATH_LIMIT, type CloudflareResult, type CloudflareWeek } from './cloudflare'
import { knownSiteKey } from './knownSites'
import { weekBefore, type ReportWeek } from './week'

/** How many countries and known sending sites are named; the rest are summed. */
export const LIST_LENGTH = 10
/** A visit that arrived with no sending site: typed, bookmarked, or hidden by the browser. */
export const DIRECT = 'direct_or_unknown'
/** A visit Cloudflare could not place in any country. */
export const UNKNOWN_COUNTRY = 'unknown'
/**
 * Stands in for a country Cloudflare did not name by its two capital
 * letters (US, DE), so nothing else — a line break, a colon, anything
 * that reads like an address — can reach the email in a country's place.
 */
export const UNREADABLE = 'unreadable_name'
const COUNTRY_CODE = /^[A-Z]{2}$/

/**
 * The summary's lines for "where on the site", in the order they are
 * printed. The globe is the home page (it moved from /explore in July
 * 2026), so the two count together.
 */
export const REPORT_SECTIONS: readonly { key: string; sections: readonly TallySection[] }[] = [
  { key: 'home_explore_globe', sections: ['home', 'explore'] },
  { key: 'discover', sections: ['discover'] },
  { key: 'feed', sections: ['feed'] },
  { key: 'on_this_day', sections: ['on-this-day'] },
  { key: 'artist_pages', sections: ['artist'] },
  { key: 'archive_artist_pages', sections: ['archive-artist'] },
  { key: 'cultures', sections: ['cultures'] },
  { key: 'artists_list', sections: ['artists'] },
  { key: 'my_page', sections: ['me'] },
  { key: 'shared_taste_maps', sections: ['taste-map'] },
  { key: 'other', sections: ['other'] },
]

export interface WeekNumbers {
  visits: number | null
  pageViews: number | null
  plays: number | null
  saves: number | null
  shares: number | null
  newAccounts: number | null
}

export interface SectionRow {
  key: string
  pageViews: number | null
  plays: number | null
  saves: number | null
  shares: number | null
}

export interface DayRow {
  day: string
  visits: number | null
  pageViews: number | null
  plays: number | null
  saves: number | null
  shares: number | null
}

export interface RankedList {
  rows: { name: string; visits: number }[]
  /** The week's visits not in the named rows, so rows + rest is the week's visits. */
  rest: number
}

/**
 * The week's visits by sending site. A row's name is DIRECT or the
 * label of a known site, and `rest` is the visits from known sites
 * beyond the named rows — a sum of what Cloudflare listed, not a
 * remainder.
 */
export interface SiteList extends RankedList {
  /**
   * Sites that are not on the known list, never named: junk sites that
   * fake visits among them, and small sites nobody has listed yet.
   */
  unlisted: { visits: number; sites: number }
  /**
   * Visits Cloudflare counted in the week and listed under no site at
   * all: it lists only its busiest sending sites. Above zero, the
   * unlisted figures are the least they can be.
   */
  unsorted: number
}

export interface WeeklyReport {
  week: ReportWeek
  numbers: WeekNumbers
  previous: WeekNumbers
  sections: SectionRow[]
  days: DayRow[]
  /** Null when Cloudflare could not be read. */
  countries: RankedList | null
  sites: SiteList | null
  /** One plain line per source: "ok", or why it is missing. */
  sources: { cloudflare: string; counter: string; accounts: string; pageViewsBySection: string }
  cloudflareStatus: CloudflareResult['status']
}

export type TallyDays = { day: string; totals: DayTotals }[]

export interface ReportInputs {
  week: ReportWeek
  cloudflare: CloudflareResult
  /** The week's daily counter totals; null when the counter could not be read. */
  tally: TallyDays | null
  previousTally: TallyDays | null
  /** When each account was created; null when the accounts could not be read. */
  accountDates: readonly string[] | null
  /** Visits and page views as the previous week's summary reported them. */
  previousCloudflare: { visits: number | null; pageViews: number | null } | null
}

type Actions = Record<TallyKind, number>
const NO_ACTIONS: { plays: null; saves: null; shares: null } = {
  plays: null,
  saves: null,
  shares: null,
}

const named = (counts: Actions) => ({
  plays: counts.play,
  saves: counts.save,
  shares: counts.share,
})

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0)

function actionTotals(tally: TallyDays | null) {
  return tally ? named(sumDays(tally.map((entry) => entry.totals)).totals) : NO_ACTIONS
}

/** Page views per site section, with pages Cloudflare left off a full list under "other". */
function pageViewsBySection(data: CloudflareWeek): Map<TallySection, number> {
  const bySection = new Map<TallySection, number>()
  for (const { path, pageViews } of data.paths) {
    const section = sectionOf(path)
    bySection.set(section, (bySection.get(section) ?? 0) + pageViews)
  }
  const unlisted = sum(data.days.map((day) => day.pageViews)) - sum(data.paths.map((p) => p.pageViews))
  if (!data.pathsComplete && unlisted > 0) {
    bySection.set('other', (bySection.get('other') ?? 0) + unlisted)
  }
  return bySection
}

function sectionRows(tally: TallyDays | null, data: CloudflareWeek | null): SectionRow[] {
  const views = data ? pageViewsBySection(data) : null
  const table = tally ? sumDays(tally.map((entry) => entry.totals)) : null
  const actionsOf = (section: TallySection): Actions =>
    table?.rows.find((row) => row.section === section)?.counts ?? { play: 0, save: 0, share: 0 }
  return REPORT_SECTIONS.map(({ key, sections }) => {
    const actions = sections.map(actionsOf)
    return {
      key,
      pageViews: views ? sum(sections.map((section) => views.get(section) ?? 0)) : null,
      plays: table ? sum(actions.map((counts) => counts.play)) : null,
      saves: table ? sum(actions.map((counts) => counts.save)) : null,
      shares: table ? sum(actions.map((counts) => counts.share)) : null,
    }
  })
}

function dayRows(week: ReportWeek, tally: TallyDays | null, data: CloudflareWeek | null): DayRow[] {
  return week.days.map((day) => {
    const visited = data?.days.find((entry) => entry.day === day)
    const counted = tally?.find((entry) => entry.day === day)
    return {
      day,
      visits: data ? (visited?.visits ?? 0) : null,
      pageViews: data ? (visited?.pageViews ?? 0) : null,
      ...(tally ? named(sumDays([counted?.totals ?? {}]).totals) : NO_ACTIONS),
    }
  })
}

function countryName(name: string): string {
  if (name === '') return UNKNOWN_COUNTRY
  return COUNTRY_CODE.test(name) ? name : UNREADABLE
}

/**
 * The busiest LIST_LENGTH names by visits (ties by name). The rest is
 * what is left of the week's visits rather than a sum of the remaining
 * rows, so it still adds up if Cloudflare cut a very long list short.
 */
function ranked(
  entries: readonly { name: string; visits: number }[],
  weekVisits: number,
): RankedList {
  const byName = new Map<string, number>()
  for (const { name, visits } of entries) byName.set(name, (byName.get(name) ?? 0) + visits)
  const sorted = [...byName.entries()]
    .map(([name, visits]) => ({ name, visits }))
    .sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name))
  const rows = sorted.slice(0, LIST_LENGTH)
  return { rows, rest: Math.max(0, weekVisits - sum(rows.map((row) => row.visits))) }
}

/**
 * Sending sites as the summary shows them: direct arrivals and known
 * sites by label, everything else as a count of visits and of sites.
 * Every figure but the last is a sum of what Cloudflare listed; what
 * it listed under no site is set apart, never guessed into a group.
 */
function siteList(
  referrers: readonly { host: string; visits: number }[],
  weekVisits: number,
): SiteList {
  const placed = referrers.map(({ host, visits }) => ({
    host: host.toLowerCase(),
    name: host === '' ? DIRECT : knownSiteKey(host),
    visits,
  }))
  const unlisted = placed.filter((row) => row.name === null)
  const unlistedVisits = sum(unlisted.map((row) => row.visits))
  const listed = placed.flatMap(({ name, visits }) => (name === null ? [] : [{ name, visits }]))
  const listedVisits = sum(listed.map((row) => row.visits))
  return {
    ...ranked(listed, listedVisits),
    unlisted: { visits: unlistedVisits, sites: new Set(unlisted.map((row) => row.host)).size },
    unsorted: Math.max(0, weekVisits - listedVisits - unlistedVisits),
  }
}

function cloudflareNote(cloudflare: CloudflareResult): string {
  if (cloudflare.status === 'not-configured') return 'not available (no Cloudflare key is set)'
  if (cloudflare.status === 'failed') return `not available (${cloudflare.reason})`
  const { days, estimatedPageViews } = cloudflare.data
  if (estimatedPageViews === 0) return 'ok'
  const pageViews = sum(days.map((day) => day.pageViews))
  const recorded = pageViews - estimatedPageViews
  return `ok (partly an estimate: Cloudflare recorded ${recorded} of the week's ${pageViews} page views and worked out the rest from a sample)`
}

function sectionViewsNote(data: CloudflareWeek | null): string {
  if (!data) return 'not available'
  return data.pathsComplete
    ? 'ok'
    : `partial (only the ${PATH_LIMIT} busiest pages were sorted; the rest are counted under other)`
}

export function buildReport(inputs: ReportInputs): WeeklyReport {
  const { week, cloudflare, tally, previousTally, accountDates, previousCloudflare } = inputs
  const data = cloudflare.status === 'ok' ? cloudflare.data : null
  const weekVisits = data ? sum(data.days.map((day) => day.visits)) : 0
  return {
    week,
    numbers: {
      visits: data ? weekVisits : null,
      pageViews: data ? sum(data.days.map((day) => day.pageViews)) : null,
      ...actionTotals(tally),
      newAccounts: accountDates ? countCreatedIn(accountDates, week) : null,
    },
    previous: {
      visits: previousCloudflare?.visits ?? null,
      pageViews: previousCloudflare?.pageViews ?? null,
      ...actionTotals(previousTally),
      newAccounts: accountDates ? countCreatedIn(accountDates, weekBefore(week)) : null,
    },
    sections: sectionRows(tally, data),
    days: dayRows(week, tally, data),
    countries: data
      ? ranked(
          data.countries.map((row) => ({ name: countryName(row.name), visits: row.visits })),
          weekVisits,
        )
      : null,
    sites: data ? siteList(data.referrers, weekVisits) : null,
    sources: {
      cloudflare: cloudflareNote(cloudflare),
      counter: tally ? 'ok' : 'not available (the counter could not be read)',
      accounts: accountDates ? 'ok' : 'not available (the accounts could not be read)',
      pageViewsBySection: sectionViewsNote(data),
    },
    cloudflareStatus: cloudflare.status,
  }
}
