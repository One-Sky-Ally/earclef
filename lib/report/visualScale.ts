/**
 * The arithmetic behind the weekly email's visual version
 * (lib/report/visual.ts): how long a bar is, how tall a column, how a
 * figure moved since the week before, and how numbers and dates are
 * written. Pure, and free of any markup.
 */

/** Height in pixels of the tallest column in a by-day chart. */
export const PLOT_HEIGHT = 100
/** Length, in percent of its track, of the longest bar in a list. */
export const BAR_FULL_PERCENT = 100
/** The least a count above zero is drawn at, so it is never invisible. */
const SMALLEST_BAR_PERCENT = 2
const SMALLEST_COLUMN = 2

/** Under this a count is printed in full; from here on it is shortened. */
const SHORTEN_FROM = 10_000
/** A shortened figure shows at most this many of its unit before the next unit takes over. */
const MOST_OF_A_UNIT = 1000
/** Below this many of its unit a shortened figure keeps one decimal (12.9K); from it, none (142K). */
const DECIMAL_BELOW = 100
const UNITS = [
  { size: 1e3, mark: 'K' },
  { size: 1e6, mark: 'M' },
  { size: 1e9, mark: 'B' },
] as const

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A count's share of the largest one, 0 to 1; 0 when there is nothing to draw. */
function share(value: number, max: number): number {
  if (!(value > 0) || !(max > 0)) return 0
  return Math.min(1, value / max)
}

/** How long a bar is, in percent of the longest bar's track. */
export function barPercent(value: number, max: number): number {
  const part = share(value, max)
  if (part === 0) return 0
  return Math.max(SMALLEST_BAR_PERCENT, Math.round(part * BAR_FULL_PERCENT))
}

/** How tall a column is, in pixels. */
export function columnHeight(value: number, max: number): number {
  const part = share(value, max)
  if (part === 0) return 0
  return Math.max(SMALLEST_COLUMN, Math.round(part * PLOT_HEIGHT))
}

export interface Change {
  direction: 'up' | 'down' | 'same'
  by: number
}

/** How a figure moved since the week before; null when either week has no figure. */
export function change(current: number | null, previous: number | null): Change | null {
  if (current === null || previous === null) return null
  if (current === previous) return { direction: 'same', by: 0 }
  return {
    direction: current > previous ? 'up' : 'down',
    by: Math.abs(current - previous),
  }
}

const inFull = new Intl.NumberFormat('en-US')

/**
 * A count as it is printed: in full under ten thousand, shortened above
 * (12.9K, 142K, 4.2M) so that even a very large one fits a narrow tile.
 */
export function figure(value: number): string {
  if (value < SHORTEN_FROM) return inFull.format(value)
  const unit =
    UNITS.find(({ size }) => Math.round(value / size) < MOST_OF_A_UNIT) ?? UNITS[UNITS.length - 1]
  const amount = value / unit.size
  const toOneDecimal = Math.round(amount * 10) / 10
  return `${toOneDecimal < DECIMAL_BELOW ? toOneDecimal : Math.round(amount)}${unit.mark}`
}

const utcDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`)

/** The weekday and the day of the month of "2026-11-30": Mon, 30. On UTC, as everywhere in the summary. */
export function dayParts(day: string): { weekday: string; date: number } {
  const date = utcDate(day)
  return { weekday: WEEKDAYS[date.getUTCDay()], date: date.getUTCDate() }
}

/** "Nov 30 – Dec 6, 2026"; both years are written when the week crosses New Year. */
export function weekLabel(week: { start: string; end: string }): string {
  const start = utcDate(week.start)
  const end = utcDate(week.end)
  const monthDay = (date: Date) => `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear()
  const from = sameYear ? monthDay(start) : `${monthDay(start)}, ${start.getUTCFullYear()}`
  return `${from} – ${monthDay(end)}, ${end.getUTCFullYear()}`
}
