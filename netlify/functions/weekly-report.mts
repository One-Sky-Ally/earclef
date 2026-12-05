import { liveRunDeps } from '../../lib/report/gather'
import { runWeeklyReport } from '../../lib/report/run'

/**
 * The owner's weekly summary of anonymous totals (lib/report): visits
 * and page views from Cloudflare, plays/saves/shares from the site's
 * own counter, and how many accounts were created — for the Monday-to-
 * Sunday UTC week that just ended, emailed to the address in the
 * WEEKLY_REPORT_TO setting.
 *
 * Three tries each Monday, 00:15, 01:15 and 06:15 UTC. Early on
 * purpose: Cloudflare keeps every page view for a little over a week
 * and one in ten after that (its docs say seven days; measured on
 * Dec 5, 2026 at more than eight), and a question that reaches further
 * back is answered wholly from the one-in-ten record — for a site this
 * size, a rough guess. So the week is read while all of it is still
 * exact; the last try starts 7 days 6 hours back. The tries are
 * safe to repeat (lib/report/run.ts): a week is remembered before it
 * is sent and never sent again; the first try holds back if a source
 * did not answer so the second can carry its figures; the third is
 * there for a morning when email or the store itself failed.
 */
const TAG = 'weekly-report:'

export default async function handler(): Promise<Response> {
  try {
    const { outcome, week } = await runWeeklyReport(new Date(), liveRunDeps())
    const line = `${TAG} ${outcome} (week ${week.start} to ${week.end})`
    if (outcome === 'send-failed') console.error(line)
    else console.info(line)
    return new Response(line, { status: outcome === 'send-failed' ? 502 : 200 })
  } catch (error) {
    console.error(`${TAG} failed`, error)
    return new Response(`${TAG} failed`, { status: 500 })
  }
}

export const config = {
  schedule: '15 0,1,6 * * 1',
}
