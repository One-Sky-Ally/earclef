/**
 * A measuring aid for the Cloudflare reader (./cloudflare.ts).
 * Cloudflare keeps exact figures for about seven days; older ones are
 * estimates worked up from roughly one page load in ten. This asks for
 * the site's totals over stretches of time of different ages — seven
 * days ending as long ago as each Monday try runs after its week (the
 * very week, when asked at that minute), stretches reaching back to
 * either side of seven days, and recent days one at a time — and says
 * for each whether Cloudflare answered exactly. It shows where the line
 * really falls, so the schedule can read a week while it is still
 * exact. Totals only, and nothing is stored. Owner-only, through
 * /api/studio/weekly-report?sampling=1.
 */
import { dayKey } from '../tally/counts'
import {
  DATASET,
  SITE_HOST,
  accountOf,
  askCloudflare,
  checkedFilter,
  cloudflareKeys,
  field,
  rows,
  total,
  withoutKey,
  type CloudflareEnv,
  type QueryArgs,
} from './cloudflare'

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const WEEK_MS = 7 * DAY_MS

/** How long after a week ends each Monday try runs (netlify/functions/weekly-report.mts). */
const TRIES: readonly { label: string; ms: number }[] = [
  { label: '15 min', ms: 15 * MINUTE_MS },
  { label: '1 h 15 min', ms: HOUR_MS + 15 * MINUTE_MS },
  { label: '6 h 15 min', ms: 6 * HOUR_MS + 15 * MINUTE_MS },
]

/** Where each "from then to now" stretch starts, closest first. */
const REACH_BACK: readonly { label: string; ms: number }[] = [
  { label: '6 days', ms: 6 * DAY_MS },
  { label: '6 days 12 h', ms: 6 * DAY_MS + 12 * HOUR_MS },
  { label: '6 days 23 h', ms: 6 * DAY_MS + 23 * HOUR_MS },
  { label: '6 days 23 h 45 min', ms: WEEK_MS - 15 * MINUTE_MS },
  { label: '7 days', ms: WEEK_MS },
  { label: '7 days 1 h', ms: WEEK_MS + HOUR_MS },
  { label: '7 days 12 h', ms: WEEK_MS + 12 * HOUR_MS },
  { label: '8 days', ms: 8 * DAY_MS },
]

/** How many full UTC days before today are asked about one at a time. */
const SINGLE_DAYS = 9

// Every stretch is asked at once and each only once, so a slow
// Cloudflare costs one six-second wait in all — inside the ten seconds
// an ordinary (not scheduled) function is given.
const ATTEMPTS_PER_WINDOW = 1
const REFUSAL = 'Cloudflare answered with an error'

export interface SamplingWindow {
  label: string
  from: string
  until: string
}

export interface WindowTotals {
  pageViews: number
  visits: number
  /** 1 is exact; 10 is an estimate from one page load in ten; null when there is nothing to judge by. */
  sampleInterval: number | null
}

/**
 * exact / estimate — what Cloudflare said of its own answer.
 * no-page-views — nothing happened in the stretch, so nothing to judge by.
 * unknown — page views, but Cloudflare did not say how they were sampled.
 * no-answer — Cloudflare stayed silent. refused — it answered with an error.
 * unreadable — the question could not be put, or its answer not read.
 */
export type Verdict =
  | 'exact'
  | 'estimate'
  | 'no-page-views'
  | 'unknown'
  | 'no-answer'
  | 'refused'
  | 'unreadable'

export interface WindowReading extends SamplingWindow {
  /** Null when Cloudflare gave no usable answer for this stretch. */
  pageViews: number | null
  visits: number | null
  sampleInterval: number | null
  verdict: Verdict
  /** Cloudflare's own words when it refused. */
  detail?: string
}

export type SamplingResult =
  | { status: 'ok'; askedAt: string; windows: WindowReading[] }
  | { status: 'not-configured' }

const instant = (ms: number): string => new Date(ms).toISOString()

/** The stretches of time to ask about, as seen from `now`. */
export function samplingWindows(now: Date): SamplingWindow[] {
  const at = now.getTime()
  const today = Date.parse(`${dayKey(now)}T00:00:00.000Z`)
  return [
    ...TRIES.map(({ label, ms }) => ({
      label: `7 days ending ${label} ago`,
      from: instant(at - ms - WEEK_MS),
      until: instant(at - ms),
    })),
    ...REACH_BACK.map(({ label, ms }) => ({
      label: `from ${label} ago to now`,
      from: instant(at - ms),
      until: instant(at),
    })),
    ...Array.from({ length: SINGLE_DAYS }, (_, index) => {
      const start = today - (index + 1) * DAY_MS
      return {
        label: `the UTC day ${dayKey(new Date(start))} alone`,
        from: instant(start),
        until: instant(start + DAY_MS),
      }
    }),
  ]
}

/** The GraphQL question for one stretch: a single total and how it was sampled. */
export function samplingQuery(args: QueryArgs): string {
  const filter = checkedFilter(args)
  return `{
  viewer {
    accounts(filter: { accountTag: "${args.accountTag}" }) {
      window: ${DATASET}(filter: ${filter}, limit: 1) {
        count
        sum { visits }
        avg { sampleInterval }
      }
    }
  }
}`
}

/** One stretch's answer; throws with the reason when Cloudflare sent anything else. */
export function parseSampling(body: unknown): WindowTotals {
  const [row] = rows(accountOf(body), 'window')
  if (!row) return { pageViews: 0, visits: 0, sampleInterval: null }
  const interval = field(row, 'avg', 'sampleInterval')
  const said = typeof interval === 'number' && Number.isFinite(interval) && interval > 0
  return {
    pageViews: total(row.count, 'page views'),
    visits: total(field(row, 'sum', 'visits'), 'visits'),
    sampleInterval: said ? interval : null,
  }
}

function verdictOf({ pageViews, sampleInterval }: WindowTotals): Verdict {
  if (pageViews === 0) return 'no-page-views'
  if (sampleInterval === null) return 'unknown'
  return sampleInterval > 1 ? 'estimate' : 'exact'
}

async function readWindow(
  window: SamplingWindow,
  keys: { token: string; accountTag: string },
  fetcher: typeof fetch,
): Promise<WindowReading> {
  const unread = { ...window, pageViews: null, visits: null, sampleInterval: null }
  try {
    const query = samplingQuery({
      accountTag: keys.accountTag,
      host: SITE_HOST,
      from: window.from,
      until: window.until,
    })
    const body = await askCloudflare(query, keys.token, fetcher, ATTEMPTS_PER_WINDOW)
    if (body === null) return { ...unread, verdict: 'no-answer' }
    const totals = parseSampling(body)
    return { ...window, ...totals, verdict: verdictOf(totals) }
  } catch (error) {
    const detail = withoutKey((error as Error).message, keys.token)
    return { ...unread, verdict: detail.startsWith(REFUSAL) ? 'refused' : 'unreadable', detail }
  }
}

/** Asks about every stretch at once; a stretch that fails says so and the rest still answer. */
export async function measureSampling(
  now: Date,
  env: CloudflareEnv = process.env,
  fetcher: typeof fetch = fetch,
): Promise<SamplingResult> {
  const keys = cloudflareKeys(env)
  if (!keys) return { status: 'not-configured' }
  const windows = await Promise.all(
    samplingWindows(now).map((window) => readWindow(window, keys, fetcher)),
  )
  return { status: 'ok', askedAt: now.toISOString(), windows }
}
