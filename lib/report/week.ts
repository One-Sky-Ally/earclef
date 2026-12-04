/**
 * The week a summary covers: Monday to Sunday on UTC, the same days the
 * anonymous counter (lib/tally/counts.ts) files its totals under. Pure.
 */
import { dayKey } from '../tally/counts'

const DAY_MS = 24 * 60 * 60 * 1000
const DAYS_IN_WEEK = 7
const MONDAY = 1
const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/

export interface ReportWeek {
  /** The Monday, "2026-11-30". */
  start: string
  /** The Sunday. */
  end: string
  /** All seven day keys, Monday first. */
  days: string[]
}

const startOfDay = (day: string): number => Date.parse(`${day}T00:00:00.000Z`)

function weekFrom(mondayTime: number): ReportWeek {
  const days = Array.from({ length: DAYS_IN_WEEK }, (_, index) =>
    dayKey(new Date(mondayTime + index * DAY_MS)),
  )
  return { start: days[0], end: days[DAYS_IN_WEEK - 1], days }
}

/** True for a real calendar date that falls on a Monday. */
export function isWeekStart(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_SHAPE.test(value)) return false
  const time = startOfDay(value)
  if (Number.isNaN(time)) return false
  const date = new Date(time)
  // "2026-02-30" must not quietly become a day in March.
  return dayKey(date) === value && date.getUTCDay() === MONDAY
}

export function weekStarting(start: string): ReportWeek {
  if (!isWeekStart(start)) throw new Error(`Not a Monday date: ${String(start).slice(0, 20)}`)
  return weekFrom(startOfDay(start))
}

/** The most recent week that has fully ended at `now`. */
export function lastCompleteWeek(now: Date): ReportWeek {
  const today = startOfDay(dayKey(now))
  const daysSinceMonday = (new Date(today).getUTCDay() + DAYS_IN_WEEK - MONDAY) % DAYS_IN_WEEK
  return weekFrom(today - (daysSinceMonday + DAYS_IN_WEEK) * DAY_MS)
}

export function weekBefore(week: ReportWeek): ReportWeek {
  return weekFrom(startOfDay(week.start) - DAYS_IN_WEEK * DAY_MS)
}

/** The week's first instant, and the first instant after it. */
export function weekInstants(week: ReportWeek): { from: string; until: string } {
  const from = startOfDay(week.start)
  return {
    from: new Date(from).toISOString(),
    until: new Date(from + DAYS_IN_WEEK * DAY_MS).toISOString(),
  }
}
