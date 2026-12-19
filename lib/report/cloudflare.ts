/**
 * One week of Cloudflare Web Analytics for the site, read through
 * Cloudflare's GraphQL Analytics API with a read-only key the owner
 * sets (CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID). It asks for
 * totals only — per day, per page address, per country, per sending
 * site — which is all Cloudflare holds: no visitor is in the answer.
 * Page addresses are folded into sections before anything is written
 * down (lib/report/summary.ts); they never reach the email.
 *
 * Without the key the answer is "not-configured"; a silent or refusing
 * Cloudflare is "failed" with the reason. Neither is ever a zero.
 */
import { weekInstants, type ReportWeek } from './week'

const ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql'
export const DATASET = 'rumPageloadEventsAdaptiveGroups'
/** The address visitors use; Cloudflare files its counts under it. */
export const SITE_HOST = 'earclef.com'

/** Rows asked for per list. A full page list is reported as partial. */
export const PATH_LIMIT = 1000
const DAY_LIMIT = 31
const COUNTRY_LIMIT = 300
/** Sending sites asked for, busiest first: the summary says so when visits fall outside them. */
export const REFERRER_LIMIT = 500

// Two tries of six seconds, plus the email send's ten, stay well inside
// the thirty seconds a scheduled function is given.
const ATTEMPTS = 2
const TIMEOUT_MS = 6000
const DETAIL_LENGTH = 300

const ACCOUNT_SHAPE = /^[0-9a-f]{32}$/
const HOST_SHAPE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/
const INSTANT_SHAPE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

export interface CloudflareWeek {
  /** Only days with at least one page view. */
  days: { day: string; visits: number; pageViews: number }[]
  paths: { path: string; pageViews: number }[]
  /** False when the page list came back full, so some pages are missing. */
  pathsComplete: boolean
  countries: { name: string; visits: number }[]
  /** Host of the sending site; "" is a direct arrival. */
  referrers: { host: string; visits: number }[]
  /**
   * How many of the week's page views Cloudflare worked out from a
   * sample instead of recording one by one; 0 when every figure is a
   * plain count. Cloudflare keeps every page view for a little over a
   * week (measured Dec 5, 2026: at least 8 days 7 hours, with ./cloudflareSampling.ts)
   * and about one in ten after that; a question that reaches further
   * back is answered wholly from the one-in-ten record. Inside the
   * first stretch a busy moment can still be thinned a little.
   */
  estimatedPageViews: number
}

export type CloudflareResult =
  | { status: 'ok'; data: CloudflareWeek }
  | { status: 'not-configured' }
  | { status: 'failed'; reason: string; detail?: string }

export type CloudflareEnv = Record<string, string | undefined>

export interface QueryArgs {
  accountTag: string
  host: string
  from: string
  until: string
}

/**
 * The filter every question shares: one site, one stretch of time, bots
 * left out. Values are written into the text of a question, so each one
 * (the account id included) must match its plain shape first — nothing
 * else can get in.
 */
export function checkedFilter({ accountTag, host, from, until }: QueryArgs): string {
  if (!ACCOUNT_SHAPE.test(accountTag)) throw new Error('The account id is not in the expected form')
  if (!HOST_SHAPE.test(host)) throw new Error('The site address is not in the expected form')
  if (!INSTANT_SHAPE.test(from) || !INSTANT_SHAPE.test(until)) {
    throw new Error('The week is not in the expected form')
  }
  return `{ datetime_geq: "${from}", datetime_lt: "${until}", requestHost: "${host}", bot: 0 }`
}

/** The GraphQL question for one week. */
export function cloudflareQuery(args: QueryArgs): string {
  const { accountTag } = args
  const filter = checkedFilter(args)
  const list = (limit: number, order: string) =>
    `${DATASET}(filter: ${filter}, limit: ${limit}, orderBy: [${order}])`
  return `{
  viewer {
    accounts(filter: { accountTag: "${accountTag}" }) {
      byDay: ${list(DAY_LIMIT, 'date_ASC')} {
        count
        sum { visits }
        avg { sampleInterval }
        dimensions { date }
      }
      byPath: ${list(PATH_LIMIT, 'count_DESC')} {
        count
        dimensions { requestPath }
      }
      byCountry: ${list(COUNTRY_LIMIT, 'sum_visits_DESC')} {
        count
        sum { visits }
        dimensions { countryName }
      }
      byReferrer: ${list(REFERRER_LIMIT, 'sum_visits_DESC')} {
        count
        sum { visits }
        dimensions { refererHost }
      }
    }
  }
}`
}

export type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function total(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`Cloudflare's answer has ${what} that is not a count`)
  }
  return Math.round(value)
}

export function field(row: Json, group: string, name: string): unknown {
  const inner = row[group]
  return isRecord(inner) ? inner[name] : undefined
}

function label(row: Json, name: string): string {
  const value = field(row, 'dimensions', name)
  if (typeof value !== 'string') throw new Error(`Cloudflare's answer has a row with no ${name}`)
  return value
}

export function rows(account: Json, name: string): Json[] {
  const list = account[name]
  if (!Array.isArray(list) || !list.every(isRecord)) {
    throw new Error(`Cloudflare's answer has no "${name}" list`)
  }
  return list
}

function firstError(body: Json): string | null {
  const { errors } = body
  if (!Array.isArray(errors) || errors.length === 0) return null
  const [first] = errors
  const message = isRecord(first) && typeof first.message === 'string' ? first.message : 'no message'
  return message.slice(0, DETAIL_LENGTH)
}

const visitsOf = (row: Json): number => total(field(row, 'sum', 'visits'), 'visits')

/**
 * How many of a day's page views were worked out, not recorded.
 * Cloudflare says how many page views each of its records stands for
 * on average (1 when every one was kept), which gives the number of
 * records; the rest of the day's page views are the estimate.
 */
function estimatedIn(row: Json): number {
  const each = field(row, 'avg', 'sampleInterval')
  if (typeof each !== 'number' || !Number.isFinite(each) || each <= 1) return 0
  const pageViews = total(row.count, 'page views')
  if (pageViews === 0) return 0
  // A day with any page views has at least one record behind it.
  const records = Math.max(1, Math.round(pageViews / each))
  return Math.max(0, pageViews - records)
}

/** The account's part of an answer; throws with the reason when Cloudflare sent anything else. */
export function accountOf(body: unknown): Json {
  if (!isRecord(body)) throw new Error("Cloudflare's answer was not readable")
  const error = firstError(body)
  if (error) throw new Error(`Cloudflare answered with an error: ${error}`)
  const viewer = isRecord(body.data) ? body.data.viewer : undefined
  const accounts = isRecord(viewer) ? viewer.accounts : undefined
  const account = Array.isArray(accounts) ? accounts[0] : undefined
  if (!isRecord(account)) throw new Error("Cloudflare's answer has no account in it")
  return account
}

/** Cloudflare's answer as plain totals; throws with the reason when it is anything else. */
export function parseCloudflare(body: unknown): CloudflareWeek {
  const account = accountOf(body)
  const byDay = rows(account, 'byDay')
  const byPath = rows(account, 'byPath')
  return {
    days: byDay.map((row) => ({
      day: label(row, 'date'),
      visits: visitsOf(row),
      pageViews: total(row.count, 'page views'),
    })),
    paths: byPath.map((row) => ({
      path: label(row, 'requestPath'),
      pageViews: total(row.count, 'page views'),
    })),
    pathsComplete: byPath.length < PATH_LIMIT,
    countries: rows(account, 'byCountry')
      .map((row) => ({ name: label(row, 'countryName'), visits: visitsOf(row) }))
      .filter((row) => row.visits > 0),
    referrers: rows(account, 'byReferrer')
      .map((row) => ({ host: label(row, 'refererHost'), visits: visitsOf(row) }))
      .filter((row) => row.visits > 0),
    estimatedPageViews: byDay.reduce((all, row) => all + estimatedIn(row), 0),
  }
}

export function cloudflareKeys(
  env: CloudflareEnv,
): { token: string; accountTag: string } | null {
  const token = env.CLOUDFLARE_API_TOKEN?.trim()
  const accountTag = env.CLOUDFLARE_ACCOUNT_ID?.trim().toLowerCase()
  return token && accountTag ? { token, accountTag } : null
}

/**
 * Sends one GraphQL question. Returns the parsed body, or null when
 * Cloudflare stayed silent (asked `attempts` times, ATTEMPTS unless
 * told otherwise). The key travels only in the Authorization header.
 */
export async function askCloudflare(
  query: string,
  token: string,
  fetcher: typeof fetch,
  attempts: number = ATTEMPTS,
): Promise<unknown | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetcher(ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      // A refusal still carries a JSON body saying why; a 5xx is worth another try.
      if (response.status >= 500) continue
      return await response.json()
    } catch {
      // Silence, a timeout or an unreadable body: ask again.
    }
  }
  return null
}

/** An error's text with the key taken out, cut to a safe length. */
export const withoutKey = (text: string, token: string): string =>
  text.split(token).join('[key]').slice(0, DETAIL_LENGTH)

export async function fetchCloudflareWeek(
  week: ReportWeek,
  env: CloudflareEnv = process.env,
  fetcher: typeof fetch = fetch,
): Promise<CloudflareResult> {
  const keys = cloudflareKeys(env)
  if (!keys) return { status: 'not-configured' }
  let query: string
  try {
    query = cloudflareQuery({ accountTag: keys.accountTag, host: SITE_HOST, ...weekInstants(week) })
  } catch (error) {
    return { status: 'failed', reason: (error as Error).message }
  }
  const body = await askCloudflare(query, keys.token, fetcher)
  if (body === null) return { status: 'failed', reason: 'Cloudflare did not answer' }
  try {
    return { status: 'ok', data: parseCloudflare(body) }
  } catch (error) {
    const detail = withoutKey((error as Error).message, keys.token)
    const refused = detail.startsWith('Cloudflare answered with an error')
    return {
      status: 'failed',
      reason: refused
        ? 'Cloudflare answered with an error'
        : "Cloudflare's answer was not in the expected form",
      detail,
    }
  }
}
