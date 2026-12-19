/**
 * The building blocks of the weekly email's visual version
 * (lib/report/visual.ts): a headline tile, a by-day column chart, a
 * list of bars. Email programs show only a small part of what a web
 * page can do, so everything here is tables and inline styles — no
 * images, no scripts, no style sheet, nothing fetched from anywhere.
 * Every word that came from outside goes through escapeHtml. Pure.
 */
import {
  barPercent,
  change,
  columnHeight,
  dayParts,
  figure,
  PLOT_HEIGHT,
} from './visualScale'

/**
 * Ear Clef's own dark surfaces and inks (app/globals.css). The three
 * series colours were checked against the card surface for people with
 * colour-blindness too (dataviz palette check, Dec 7, 2026): a colour
 * always means the same figure — visits, page views or plays.
 */
export const COLOR = {
  page: '#0f100c',
  card: '#191a14',
  tile: '#22231b',
  line: '#2c2d25',
  axis: '#4a4b42',
  text: '#f3efe6',
  soft: '#d4cfc3',
  muted: '#a39e90',
  accent: '#d7a553',
  /** The plain block is set like a slip of paper: links a mail program adds stay readable on it. */
  paper: '#f3efe6',
  paperInk: '#18140b',
  visits: '#338ced',
  pageViews: '#b08540',
  plays: '#9887ef',
  up: '#0aac23',
  down: '#eb6263',
  warn: '#fbb315',
} as const

export const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
/** The plain summary's own words for a figure that could not be read (lib/report/layout.ts). */
export const NOT_AVAILABLE = 'not available'

/** Under this, every column carries its figure; above, only each series' tallest. */
const LABEL_EVERY_COLUMN_BELOW = 1000
const TILES_PER_ROW = 3
/** Room above the tallest column for the figure it carries. */
const LABEL_ROOM = 16
const COLUMN_WIDTH = 14
/** Each day's share of a by-day chart: a week across, evenly. */
const DAY_WIDTH = '14%'
const LIST_BAR_THICKNESS = 10
const TABLE_BAR_THICKNESS = 8
/** The cells of a bar-list row after its optional flag: name, bar, figure. */
const BAR_ROW_CELLS = 3
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"'
const BLANK = 'font-size:0;line-height:0'

export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

export const table = (rows: string, attrs = 'width="100%"'): string =>
  `<table ${TABLE} ${attrs}>${rows}</table>`

export const quiet = (words: string): string =>
  `<div style="font-size:13px;line-height:18px;color:${COLOR.muted}">${escapeHtml(words)}</div>`

/** A titled part of the email, set off from the one above by a hairline. */
export function panel(title: string, body: string): string {
  return (
    `<div style="margin-top:22px;padding-top:18px;border-top:1px solid ${COLOR.line}">` +
    `<div style="font-size:15px;line-height:20px;font-weight:600;color:${COLOR.text};margin-bottom:10px">${escapeHtml(title)}</div>` +
    `${body}</div>`
  )
}

const sign = (glyph: string, color: string): string =>
  `<span style="color:${color}">${glyph}</span>`

export interface Tile {
  label: string
  value: number | null
  previous: number | null
}

function movement({ value, previous }: Tile): string {
  if (value === null) return ''
  const moved = change(value, previous)
  if (!moved || previous === null) return 'No figure for the week before'
  const before = `${figure(previous)} the week before`
  if (moved.direction === 'same') return `No change · ${before}`
  const arrow = moved.direction === 'up' ? sign('▲', COLOR.up) : sign('▼', COLOR.down)
  return `${arrow} ${figure(moved.by)} · ${before}`
}

function tile(item: Tile): string {
  const value =
    item.value === null
      ? `<div style="font-size:14px;line-height:32px;color:${COLOR.muted}">${NOT_AVAILABLE}</div>`
      : `<div style="font-size:26px;line-height:32px;font-weight:600;color:${COLOR.text};white-space:nowrap">${figure(item.value)}</div>`
  return (
    `<td width="32%" valign="top" bgcolor="${COLOR.tile}" style="width:32%;background:${COLOR.tile};border-radius:10px;padding:12px 10px">` +
    `<div style="font-size:11px;line-height:14px;letter-spacing:0.04em;text-transform:uppercase;color:${COLOR.muted}">${escapeHtml(item.label)}</div>` +
    value +
    `<div style="font-size:11px;line-height:15px;color:${COLOR.soft};min-height:15px">${movement(item)}</div>` +
    `</td>`
  )
}

/** The space between two tiles, across and down. Cells, because mail programs drop negative margins. */
const TILE_GAP = `<td width="8" style="width:8px;min-width:8px;${BLANK}">&nbsp;</td>`
const TILE_ROW_GAP = `<tr><td colspan="${TILES_PER_ROW * 2 - 1}" style="height:8px;${BLANK}">&nbsp;</td></tr>`

/** The headline figures, three to a row. */
export function tileGrid(tiles: readonly Tile[]): string {
  const rows = Array.from({ length: Math.ceil(tiles.length / TILES_PER_ROW) }, (_, row) => {
    const inRow = tiles.slice(row * TILES_PER_ROW, (row + 1) * TILES_PER_ROW)
    return `<tr>${inRow.map(tile).join(TILE_GAP)}</tr>`
  })
  return table(rows.join(TILE_ROW_GAP))
}

export interface Series {
  name: string
  color: string
  values: readonly number[]
}

/** The key to a chart with more than one series: a swatch and a name each. */
export function legend(series: readonly Series[]): string {
  const keys = series.map(
    ({ name, color }) =>
      `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${color}"></span>` +
      `<span style="padding:0 14px 0 6px">${escapeHtml(name)}</span>`,
  )
  return `<div style="font-size:12px;line-height:16px;color:${COLOR.soft};margin-bottom:8px">${keys.join('')}</div>`
}

function column(value: number, max: number, color: string, labelled: boolean): string {
  const height = columnHeight(value, max)
  // A day with nothing is an empty place on the baseline: a row of 0s only crowds it.
  const label =
    labelled && value > 0
      ? `<div style="font-size:10px;line-height:14px;color:${COLOR.soft}">${figure(value)}</div>`
      : ''
  const bar =
    height > 0
      ? `<div style="height:${height}px;width:${COLUMN_WIDTH}px;margin:0 auto;background:${color};border-radius:4px 4px 0 0;${BLANK}">&nbsp;</div>`
      : ''
  return `<td valign="bottom" align="center" style="padding:0 1px">${label}${bar}</td>`
}

/**
 * One group of columns per day, every series on the one shared scale.
 * With small figures each column carries its own; with long ones only
 * each series' tallest does, and the plain block below has the rest.
 */
export function columnChart(days: readonly string[], series: readonly Series[]): string {
  const max = Math.max(0, ...series.flatMap((one) => one.values))
  const labelEvery = max < LABEL_EVERY_COLUMN_BELOW
  const peaks = series.map((one) => Math.max(0, ...one.values))
  const groups = days.map((_, day) => {
    const columns = series.map((one, index) => {
      const value = one.values[day] ?? 0
      const labelled = labelEvery || (value > 0 && value === peaks[index])
      return column(value, max, one.color, labelled)
    })
    return `<td width="${DAY_WIDTH}" valign="bottom" align="center" style="width:${DAY_WIDTH};height:${PLOT_HEIGHT + LABEL_ROOM}px;padding:0 2px">${table(`<tr>${columns.join('')}</tr>`, 'align="center"')}</td>`
  })
  // The weekday over the date: side by side they run into the next day on a phone.
  const labels = days.map((day) => {
    const { weekday, date } = dayParts(day)
    return `<td align="center" style="border-top:1px solid ${COLOR.axis};padding-top:5px;font-size:11px;line-height:14px;color:${COLOR.muted}">${weekday}<br>${date}</td>`
  })
  return table(`<tr>${groups.join('')}</tr><tr>${labels.join('')}</tr>`)
}

const bar = (percent: number, color: string, thickness: number): string =>
  percent > 0
    ? `<div style="width:${percent}%;height:${thickness}px;background:${color};border-radius:0 4px 4px 0;${BLANK}">&nbsp;</div>`
    : ''

export interface BarRow {
  /** Shown before the name, in its own narrow column: a country's flag. */
  lead?: string
  name: string
  value: number
}

const ROW = 'padding:5px 0;font-size:13px;line-height:18px'

/**
 * Mail programs turn anything shaped like a web address into a link, so
 * a name in a drawn list is kept from becoming something to click: an
 * invisible break before each dot leaves it reading the same and no
 * longer an address. (Escaped text has no dots of its own to trip on.)
 * A second line of defence only: no site's address reaches a list at
 * all (lib/report/knownSites.ts), and a country's name has no dot.
 */
export const unlinked = (escaped: string): string => escaped.replace(/\./g, '&zwnj;.')

interface BarStyle {
  max: number
  color: string
  withLead: boolean
}

function barRow(row: BarRow, { max, color, withLead }: BarStyle): string {
  const lead = withLead
    ? `<td width="28" style="width:28px;${ROW};font-size:17px">${escapeHtml(row.lead ?? '')}</td>`
    : ''
  return (
    `<tr>${lead}` +
    `<td width="42%" style="width:42%;${ROW};padding-right:10px;color:${COLOR.text};word-break:break-word">${unlinked(escapeHtml(row.name))}</td>` +
    `<td valign="middle" style="${ROW}">${bar(barPercent(row.value, max), color, LIST_BAR_THICKNESS)}</td>` +
    `<td width="52" align="right" style="width:52px;${ROW};padding-left:8px;color:${COLOR.text};white-space:nowrap">${figure(row.value)}</td>` +
    `</tr>`
  )
}

export interface BarList {
  rows: readonly BarRow[]
  color: string
  /** What the list leaves out, summed; null when it leaves nothing out. */
  rest: { name: string; value: number } | null
}

/**
 * Bars for a ranked list, longest first. What the list leaves out is
 * one more line without a bar: it is a sum, so a bar would outgrow the
 * rows it sits under.
 */
export function barList({ rows, color, rest }: BarList): string {
  const withLead = rows.some((row) => row.lead !== undefined)
  const max = Math.max(0, ...rows.map((row) => row.value))
  const style: BarStyle = { max, color, withLead }
  const restRow = rest
    ? `<tr><td colspan="${BAR_ROW_CELLS - 1 + (withLead ? 1 : 0)}" style="${ROW};color:${COLOR.muted}">${escapeHtml(rest.name)}</td>` +
      `<td align="right" style="${ROW};padding-left:8px;color:${COLOR.muted};white-space:nowrap">${figure(rest.value)}</td></tr>`
    : ''
  return table(rows.map((row) => barRow(row, style)).join('') + restRow)
}

const HEAD = `padding:0 0 6px;font-size:11px;line-height:14px;color:${COLOR.muted}`
/** A cell of the table's body, with the hairline that rules its row off from the one above. */
const CELL = `padding:5px 0;font-size:12px;line-height:17px;border-top:1px solid ${COLOR.line}`

const count = (value: number | null): string =>
  value === null
    ? `<span style="color:${COLOR.muted}">–</span>`
    : `<span style="color:${value === 0 ? COLOR.muted : COLOR.text}">${figure(value)}</span>`

function measureCell(value: number | null, max: number, color: string): string {
  const track = `<td valign="middle">${bar(value === null ? 0 : barPercent(value, max), color, TABLE_BAR_THICKNESS)}</td>`
  const number = `<td width="40" align="right" style="width:40px;font-size:12px;line-height:17px;white-space:nowrap">${count(value)}</td>`
  return `<td width="28%" style="width:28%;${CELL};padding-right:8px">${table(`<tr>${track}${number}</tr>`)}</td>`
}

export interface Measure {
  heading: string
  color: string
  values: readonly (number | null)[]
}

export interface PlainColumn {
  heading: string
  values: readonly (number | null)[]
}

/**
 * A table of names with a bar and a figure for each measure, and plain
 * figures after. Each measure's bars share a scale of their own.
 */
export function measureTable(
  names: readonly string[],
  measures: readonly Measure[],
  plain: readonly PlainColumn[],
): string {
  const maxes = measures.map((one) => Math.max(0, ...one.values.map((value) => value ?? 0)))
  const head =
    `<tr><td style="${HEAD}">&nbsp;</td>` +
    measures.map((one) => `<td style="${HEAD}">${escapeHtml(one.heading)}</td>`).join('') +
    plain
      .map((one) => `<td align="right" style="${HEAD};padding-left:10px">${escapeHtml(one.heading)}</td>`)
      .join('') +
    `</tr>`
  const rows = names.map((name, row) => {
    const bars = measures.map((one, index) =>
      measureCell(one.values[row] ?? null, maxes[index], one.color),
    )
    const figures = plain.map(
      (one) =>
        `<td align="right" style="${CELL};padding-left:10px;white-space:nowrap">${count(one.values[row] ?? null)}</td>`,
    )
    return (
      `<tr><td style="${CELL};padding-right:8px;color:${COLOR.text}">${escapeHtml(name)}</td>` +
      `${bars.join('')}${figures.join('')}</tr>`
    )
  })
  return table(head + rows.join(''))
}

/**
 * One count under a list. With `flagged` it wears the warning sign and
 * the caution box's edge, so it is seen; without, it is a quiet line.
 */
export function countLine(about: string, count: string, flagged: boolean): string {
  const words = `<span style="color:${flagged ? COLOR.text : COLOR.muted}">${escapeHtml(about)}:</span> ${escapeHtml(count)}`
  if (!flagged) {
    return `<div style="margin-top:10px;font-size:12px;line-height:17px;color:${COLOR.muted}">${words}</div>`
  }
  return `<div style="margin-top:10px;padding:8px 12px;border-left:3px solid ${COLOR.warn};background:${COLOR.tile};border-radius:0 8px 8px 0;font-size:12px;line-height:17px;color:${COLOR.soft}">${sign('⚠', COLOR.warn)} ${words}</div>`
}

/** A caution above the figures: a warning sign, what it is about, and why. */
export function cautions(lines: readonly { about: string; why: string }[]): string {
  if (lines.length === 0) return ''
  const items = lines.map(
    ({ about, why }) =>
      `<div style="margin-top:4px">${sign('⚠', COLOR.warn)} <span style="color:${COLOR.text}">${escapeHtml(about)}:</span> ${escapeHtml(why)}</div>`,
  )
  return `<div style="margin:0 0 14px;padding:10px 12px;border-left:3px solid ${COLOR.warn};background:${COLOR.tile};border-radius:0 8px 8px 0;font-size:12px;line-height:17px;color:${COLOR.soft}">${items.join('')}</div>`
}
