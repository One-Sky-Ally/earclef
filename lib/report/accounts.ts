/**
 * New accounts in a week, as a number. The only thing read from an
 * account for this is the moment it was created (lib/fans/store.ts
 * listFanCreatedDates); the privacy page says so. Pure.
 */
import { weekInstants, type ReportWeek } from './week'

export function countCreatedIn(createdDates: readonly string[], week: ReportWeek): number {
  const { from, until } = weekInstants(week)
  const start = Date.parse(from)
  const end = Date.parse(until)
  return createdDates.filter((created) => {
    const time = Date.parse(created)
    return !Number.isNaN(time) && time >= start && time < end
  }).length
}
