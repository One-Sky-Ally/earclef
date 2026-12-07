/**
 * One try at sending the weekly summary. The schedule calls this a few
 * times each Monday (netlify/functions/weekly-report.mts); the rules
 * here make that safe:
 *
 * - A week is remembered BEFORE its email goes out, and nothing is sent
 *   if it cannot be remembered or if the store cannot say whether it
 *   was already sent. So no failure of the store can send a week twice.
 * - A send that fails takes its mark back, so the next try sends.
 * - Soon after the week ends, a source that did not answer is waited
 *   for, so a later try can carry its figures instead of "not
 *   available". A source that was never set up is not waited for.
 *
 * Everything it touches is handed in, so the rules can be tested.
 */
import { renderMessage } from './message'
import type { WeeklyReport } from './summary'
import { lastCompleteWeek, weekInstants, type ReportWeek } from './week'

/** How long after a week ends a source that did not answer is waited for. */
export const WAIT_FOR_SOURCES_MS = 45 * 60 * 1000

/** Kept per sent week: next week's "previous week" figures come from here. */
export interface SentRecord {
  sentAt: string
  visits: number | null
  pageViews: number | null
}

export type RunOutcome =
  | 'sent'
  | 'already-sent'
  | 'no-recipient'
  | 'waiting-for-sources'
  | 'send-failed'

export interface RunDeps {
  recipient: () => string | null
  /** Must throw, not answer null, when the store cannot be read. */
  readSent: (weekStart: string) => Promise<SentRecord | null>
  /** Must throw when the week could not be remembered. */
  markSent: (weekStart: string, record: SentRecord) => Promise<void>
  forgetSent: (weekStart: string) => Promise<void>
  gather: (week: ReportWeek) => Promise<WeeklyReport>
  /** `html` is the visual version; the plain `text` is always there. */
  send: (message: { to: string; subject: string; text: string; html?: string }) => Promise<boolean>
}

function worthWaiting(report: WeeklyReport, now: Date): boolean {
  const sinceWeekEnded = now.getTime() - Date.parse(weekInstants(report.week).until)
  const unanswered =
    report.cloudflareStatus === 'failed' ||
    report.numbers.plays === null ||
    report.numbers.newAccounts === null
  return unanswered && sinceWeekEnded < WAIT_FOR_SOURCES_MS
}

export async function runWeeklyReport(
  now: Date,
  deps: RunDeps,
  week: ReportWeek = lastCompleteWeek(now),
): Promise<{ outcome: RunOutcome; week: ReportWeek }> {
  const to = deps.recipient()
  if (!to) return { outcome: 'no-recipient', week }
  if (await deps.readSent(week.start)) return { outcome: 'already-sent', week }

  const report = await deps.gather(week)
  if (worthWaiting(report, now)) return { outcome: 'waiting-for-sources', week }

  await deps.markSent(week.start, {
    sentAt: now.toISOString(),
    visits: report.numbers.visits,
    pageViews: report.numbers.pageViews,
  })
  if (await deps.send({ to, ...renderMessage(report) })) return { outcome: 'sent', week }

  try {
    await deps.forgetSent(week.start)
  } catch (cause) {
    throw new Error(
      `The summary for the week of ${week.start} failed to send and its mark could not be taken back, so it will not be retried`,
      { cause },
    )
  }
  return { outcome: 'send-failed', week }
}
