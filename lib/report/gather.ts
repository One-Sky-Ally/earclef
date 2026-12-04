/**
 * Reads the weekly summary's sources for one week and hands them to
 * the pure builder (lib/report/summary.ts): the anonymous counter's
 * daily totals, the dates accounts were created, Cloudflare's totals,
 * and what last week's summary reported. Also wires those readers and
 * the email send into the run rules (lib/report/run.ts) for the
 * schedule. Relative imports only — the Netlify function bundles this.
 */
import { listFanCreatedDates } from '../fans/store'
import { sendOwnerSummary } from '../membership/email'
import { readDays } from '../tally/store'
import { fetchCloudflareWeek, type CloudflareResult } from './cloudflare'
import { reportRecipient } from './recipient'
import type { RunDeps } from './run'
import { forgetSent, markSent, readSent } from './store'
import { buildReport, type TallyDays, type WeeklyReport } from './summary'
import { weekBefore, type ReportWeek } from './week'

/** The week's counter totals, or null when the store could not answer for every day. */
async function readWeekTally(week: ReportWeek): Promise<TallyDays | null> {
  const days = await readDays(week.days)
  return days.every((entry) => entry.read)
    ? days.map(({ day, totals }) => ({ day, totals }))
    : null
}

export interface Gathered {
  report: WeeklyReport
  /** Cloudflare's own answer, for the owner-only preview's troubleshooting. */
  cloudflare: CloudflareResult
}

export async function gatherReport(week: ReportWeek): Promise<Gathered> {
  const before = weekBefore(week)
  const [cloudflare, tally, previousTally, accountDates, previousSent] = await Promise.all([
    fetchCloudflareWeek(week),
    readWeekTally(week),
    readWeekTally(before),
    listFanCreatedDates(),
    // Last week's figures are a nicety: without them that line reads "not available".
    readSent(before.start).catch(() => null),
  ])
  const report = buildReport({
    week,
    cloudflare,
    tally,
    previousTally,
    accountDates,
    previousCloudflare: previousSent,
  })
  return { report, cloudflare }
}

/** The real readers and sender, for the Monday schedule. */
export function liveRunDeps(): RunDeps {
  return {
    recipient: () => reportRecipient(),
    readSent,
    markSent,
    forgetSent,
    gather: async (week) => (await gatherReport(week)).report,
    send: sendOwnerSummary,
  }
}
