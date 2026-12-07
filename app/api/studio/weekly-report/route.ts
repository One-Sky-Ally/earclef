import { isOwner, unauthorized } from '@/lib/curation/auth'
import { emailConfigured, sendOwnerSummary } from '@/lib/membership/email'
import { isTypeName, probeCloudflareType } from '@/lib/report/cloudflareProbe'
import { measureSampling } from '@/lib/report/cloudflareSampling'
import { gatherReport } from '@/lib/report/gather'
import { renderMessage } from '@/lib/report/message'
import { RECIPIENT_SETTING, reportRecipient } from '@/lib/report/recipient'
import { readSent } from '@/lib/report/store'
import {
  isWeekStart,
  lastCompleteWeek,
  weekStarting,
  type ReportWeek,
} from '@/lib/report/week'

/**
 * The weekly summary (lib/report), for the owner (x-owner-key).
 *
 * GET  — the summary exactly as it would be emailed, without sending
 *        (`text` is the plain layout, `html` the visual version):
 *        the last full week, or ?week=<its Monday> for an earlier one.
 *        ?probe=<TypeName> instead asks Cloudflare to describe one of
 *        its API's types (troubleshooting; lib/report/cloudflareProbe).
 *        ?sampling=1 instead asks Cloudflare how far back its figures
 *        are still exact (lib/report/cloudflareSampling).
 * POST — sends that summary now to the WEEKLY_REPORT_TO address, with
 *        "[test]" in the subject. It is not remembered as the week's
 *        send, so Monday's schedule is unaffected.
 *
 * The recipient's address is never in a response — only whether one is set.
 */
const TEST_PREFIX = '[test] '
const WEEK_ERROR = 'week must be the Monday (YYYY-MM-DD) of a week that has ended'

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

/** The week asked for, the last full one by default; null when it is not a week that has ended. */
function askedWeek(request: Request, now: Date): ReportWeek | null {
  const value = new URL(request.url).searchParams.get('week')
  const latest = lastCompleteWeek(now)
  if (value === null) return latest
  return isWeekStart(value) && value <= latest.start ? weekStarting(value) : null
}

export async function GET(request: Request): Promise<Response> {
  if (!isOwner(request)) return unauthorized()
  try {
    const params = new URL(request.url).searchParams
    const probe = params.get('probe')
    if (probe !== null) {
      if (!isTypeName(probe)) return json({ error: 'probe must be a type name' }, 400)
      return json(await probeCloudflareType(probe))
    }
    if (params.has('sampling')) return json(await measureSampling(new Date()))
    const week = askedWeek(request, new Date())
    if (!week) return json({ error: WEEK_ERROR }, 400)
    const [{ report, cloudflare }, sent] = await Promise.all([
      gatherReport(week),
      readSent(week.start),
    ])
    return json({
      week: { start: week.start, end: week.end },
      ...renderMessage(report),
      sources: report.sources,
      cloudflareDetail: cloudflare.status === 'failed' ? (cloudflare.detail ?? null) : null,
      recipientSet: reportRecipient() !== null,
      emailConfigured: emailConfigured(),
      scheduledSendAt: sent?.sentAt ?? null,
    })
  } catch (error) {
    console.error('weekly-report preview failed:', error)
    return json({ error: 'Could not build the summary' }, 500)
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!isOwner(request)) return unauthorized()
  const to = reportRecipient()
  if (!to) {
    return json(
      { sent: false, error: `${RECIPIENT_SETTING} is not set, or is not one email address` },
      409,
    )
  }
  const week = askedWeek(request, new Date())
  if (!week) return json({ sent: false, error: WEEK_ERROR }, 400)
  try {
    const { report } = await gatherReport(week)
    const message = renderMessage(report)
    const sent = await sendOwnerSummary({ ...message, to, subject: `${TEST_PREFIX}${message.subject}` })
    return json({ sent, week: { start: week.start, end: week.end } }, sent ? 200 : 502)
  } catch (error) {
    console.error('weekly-report test send failed:', error)
    return json({ sent: false, error: 'Could not build or send the summary' }, 500)
  }
}
