/**
 * The weekly summary's visual version: the same week's figures as
 * headline tiles, by-day charts and bars, for the owner to take in at a
 * glance. It is the HTML half of the email; the plain text
 * (lib/report/layout.ts) is the other half, unchanged, and is also
 * repeated whole at the foot of this one — so whichever half a mail
 * program or an assistant reads, the fixed layout is there.
 *
 * It draws only what the plain summary already holds: no figure is in
 * here that is not in there, and nothing is fetched to show it (flags
 * are emoji, charts are table cells). Pure.
 */
import { REFERRER_LIMIT } from './cloudflare'
import { countryLabel } from './countryFlag'
import { knownSiteName } from './knownSites'
import { REPORT_FORMAT } from './layout'
import { DIRECT, type RankedList, type SiteList, type WeeklyReport } from './summary'
import {
  barList,
  cautions,
  COLOR,
  columnChart,
  countLine,
  escapeHtml,
  FONT,
  legend,
  measureTable,
  NOT_AVAILABLE,
  panel,
  quiet,
  tileGrid,
  type BarRow,
  type Series,
} from './visualParts'
import { figure, weekLabel } from './visualScale'

/** The plain summary's section keys, as a person would say them. */
export const SECTION_NAMES: Record<string, string> = {
  home_explore_globe: 'Home and globe',
  discover: 'Discover',
  feed: 'Feed',
  on_this_day: 'On this day',
  artist_pages: 'Artist pages',
  archive_artist_pages: 'Archive artist pages',
  cultures: 'Cultures',
  artists_list: 'Artists list',
  my_page: 'My page',
  shared_taste_maps: 'Shared taste maps',
  other: 'Other pages',
}

const SOURCE_NAMES: Record<keyof WeeklyReport['sources'], string> = {
  cloudflare: 'Visits, page views, countries and sites (Cloudflare)',
  counter: 'Plays, saves and shares (the counter)',
  accounts: 'New accounts',
  pageViewsBySection: 'Page views by section',
}
const SOURCE_OK = 'ok'
const DIRECT_NAME = 'Direct or unknown'
/** Shown in place of any sending site that is not a known label: its own name is never printed. */
const UNNAMED_SITE_NAME = 'A site not on the list'
const NO_VISITS = 'No visits this week'
const UNLISTED_SITES = 'Unlisted sites, possibly junk'
const UNSORTED_VISITS = 'Not sorted by site'
const UNSORTED_WHY = `Cloudflare lists only its ${REFERRER_LIMIT} busiest sending sites`
/** Fake sending sites are an old trick for getting a site's owner to look them up. */
const SITES_RULE =
  "Only sites on Ear Clef's list of well-known sites are named. All others are counted together and never named."
const MONO = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'

function header(report: WeeklyReport): string {
  return (
    `<div style="font-size:12px;line-height:16px;letter-spacing:0.14em;text-transform:uppercase;color:${COLOR.accent}">Ear Clef</div>` +
    `<div style="font-size:24px;line-height:30px;font-weight:600;color:${COLOR.text};margin-top:2px">Weekly summary</div>` +
    `<div style="font-size:13px;line-height:18px;color:${COLOR.muted};margin:2px 0 16px">${escapeHtml(weekLabel(report.week))} · Monday to Sunday, UTC</div>`
  )
}

/** "ok (partly an estimate: …)" reads better without its wrapping. */
const whyOf = (note: string): string => /^ok \((.*)\)$/.exec(note)?.[1] ?? note

function sourceCautions(sources: WeeklyReport['sources']): string {
  const keys = Object.keys(SOURCE_NAMES) as (keyof WeeklyReport['sources'])[]
  return cautions(
    keys
      .filter((key) => sources[key] !== SOURCE_OK)
      .map((key) => ({ about: SOURCE_NAMES[key], why: whyOf(sources[key]) })),
  )
}

function tiles({ numbers, previous }: WeeklyReport): string {
  return tileGrid([
    { label: 'Visits', value: numbers.visits, previous: previous.visits },
    { label: 'Page views', value: numbers.pageViews, previous: previous.pageViews },
    { label: 'Plays', value: numbers.plays, previous: previous.plays },
    { label: 'Saves', value: numbers.saves, previous: previous.saves },
    { label: 'Shares', value: numbers.shares, previous: previous.shares },
    { label: 'New accounts', value: numbers.newAccounts, previous: previous.newAccounts },
  ])
}

/** A by-day chart, or "not available" when any day of a series has no figure. */
function byDay(
  title: string,
  report: WeeklyReport,
  series: readonly { name: string; color: string; values: readonly (number | null)[] }[],
): string {
  const read = series.every((one) => one.values.every((value) => value !== null))
  if (!read) return panel(title, quiet(NOT_AVAILABLE))
  const drawn: Series[] = series.map((one) => ({
    ...one,
    values: one.values.map((value) => value ?? 0),
  }))
  const key = drawn.length > 1 ? legend(drawn) : ''
  return panel(title, key + columnChart(report.week.days, drawn))
}

function sections(report: WeeklyReport): string {
  const rows = report.sections
  const unread = rows.every((row) => row.pageViews === null && row.plays === null)
  if (unread) return panel('Where on the site', quiet(NOT_AVAILABLE))
  const body = measureTable(
    rows.map((row) => (Object.hasOwn(SECTION_NAMES, row.key) ? SECTION_NAMES[row.key] : row.key)),
    [
      { heading: 'Page views', color: COLOR.pageViews, values: rows.map((row) => row.pageViews) },
      { heading: 'Plays', color: COLOR.plays, values: rows.map((row) => row.plays) },
    ],
    [
      { heading: 'Saves', values: rows.map((row) => row.saves) },
      { heading: 'Shares', values: rows.map((row) => row.shares) },
    ],
  )
  const anyMissing = rows.some((row) => row.pageViews === null || row.plays === null)
  return panel('Where on the site', body + (anyMissing ? quiet(`– ${NOT_AVAILABLE}`) : ''))
}

interface Ranking {
  list: RankedList
  restName: string
  toRow: (name: string) => Omit<BarRow, 'value'>
}

/** The bars of a ranked list; "" when it has neither a named row nor a rest. */
function bars({ list, restName, toRow }: Ranking): string {
  if (list.rows.length === 0 && list.rest === 0) return ''
  const rows = list.rows.map((row) => ({ ...toRow(row.name), value: row.visits }))
  const rest = list.rest > 0 ? { name: restName, value: list.rest } : null
  return barList({ rows, color: COLOR.visits, rest })
}

const countryRow = (name: string): Omit<BarRow, 'value'> => {
  const { flag, name: full } = countryLabel(name)
  return { lead: flag, name: full }
}

function countries(list: RankedList | null): string {
  const title = 'Visits by country'
  if (!list) return panel(title, quiet(NOT_AVAILABLE))
  // Visits no named row accounts for are still visits: they show on the "other" line.
  return panel(
    title,
    bars({ list, restName: 'Other countries', toRow: countryRow }) || quiet(NO_VISITS),
  )
}

/** A known site by its plain name. Anything else is never printed as it came. */
const siteRow = (name: string): Omit<BarRow, 'value'> => ({
  name: name === DIRECT ? DIRECT_NAME : (knownSiteName(name) ?? UNNAMED_SITE_NAME),
})

const counted = (value: number, one: string, many: string): string =>
  `${figure(value)} ${value === 1 ? one : many}`

/**
 * The sites that are never named, as a count: flagged when there are
 * any. When Cloudflare listed some visits under no site, the count is
 * the least it can be, and says so.
 */
function unlistedLine({ unlisted, unsorted }: SiteList): string {
  const visits = counted(unlisted.visits, 'visit', 'visits')
  if (unlisted.visits === 0) return countLine(UNLISTED_SITES, visits, false)
  const least = unsorted > 0 ? 'at least ' : ''
  const sites = counted(unlisted.sites, 'site', 'sites')
  return countLine(UNLISTED_SITES, `${least}${visits} from ${least}${sites}`, true)
}

/** Visits Cloudflare listed under no site: a line only when there are any. */
const unsortedLine = (unsorted: number): string =>
  unsorted > 0
    ? countLine(UNSORTED_VISITS, `${counted(unsorted, 'visit', 'visits')} (${UNSORTED_WHY})`, false)
    : ''

function sites(list: SiteList | null): string {
  const title = 'Visits by sending site'
  if (!list) return panel(title, quiet(NOT_AVAILABLE))
  const drawn = bars({ list, restName: 'Other known sites', toRow: siteRow })
  if (!drawn && list.unlisted.visits === 0 && list.unsorted === 0) {
    return panel(title, quiet(NO_VISITS))
  }
  const rule = `<div style="font-size:11px;line-height:15px;color:${COLOR.muted};margin-top:8px">${escapeHtml(SITES_RULE)}</div>`
  return panel(title, drawn + unlistedLine(list) + unsortedLine(list.unsorted) + rule)
}

function plainBlock(text: string): string {
  return panel(
    'The same figures in plain text',
    `<div style="font-size:12px;line-height:17px;color:${COLOR.muted};margin-bottom:10px">Laid out the same way every week (format ${REPORT_FORMAT}), for an assistant to read.</div>` +
      `<pre style="margin:0;padding:14px;background:${COLOR.paper};border-radius:8px;color:${COLOR.paperInk};font-family:${MONO};font-size:11px;line-height:16px;white-space:pre-wrap;word-break:break-word">${escapeHtml(text)}</pre>`,
  )
}

function page(body: string): string {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="dark"></head>` +
    `<body style="margin:0;padding:0;background:${COLOR.page}">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${COLOR.page}" style="background:${COLOR.page}"><tr><td align="center" style="padding:16px 8px">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${COLOR.card}" style="max-width:600px;background:${COLOR.card};border-radius:14px"><tr>` +
    `<td style="padding:24px 20px;font-family:${FONT};color:${COLOR.text};text-align:left">${body}</td>` +
    `</tr></table></td></tr></table></body></html>`
  )
}

/** The email's HTML half: the week drawn, then `text` — the plain summary — whole. */
export function renderVisual(report: WeeklyReport, text: string): string {
  const { days } = report
  return page(
    [
      header(report),
      sourceCautions(report.sources),
      tiles(report),
      byDay('Visits and page views by day', report, [
        { name: 'Visits', color: COLOR.visits, values: days.map((day) => day.visits) },
        { name: 'Page views', color: COLOR.pageViews, values: days.map((day) => day.pageViews) },
      ]),
      byDay('Plays by day', report, [
        { name: 'Plays', color: COLOR.plays, values: days.map((day) => day.plays) },
      ]),
      sections(report),
      countries(report.countries),
      sites(report.sites),
      plainBlock(text),
    ].join(''),
  )
}
