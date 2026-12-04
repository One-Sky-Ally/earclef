/**
 * What the weekly summary remembers: for each week it has sent, when,
 * and the visits and page views it reported — two totals, so the next
 * summary's "previous week" line matches what the last email said (and
 * because Cloudflare keeps exact figures for only about a week).
 * Blobs "weekly-report" store, one small entry per week.
 *
 * Unlike the site's other stores, a failure here is NOT passed over:
 * whether a week was sent decides whether an email goes out, so a store
 * that cannot answer must stop the run (lib/report/run.ts) rather than
 * be read as "not sent". Only local dev, where the library says there
 * is no store at all, remembers in memory until the server restarts.
 */
import { getStore } from '@netlify/blobs'
import type { SentRecord } from './run'

const devState = globalThis as unknown as { __earclefDevReports?: Map<string, SentRecord> }
const devSent = (devState.__earclefDevReports ??= new Map())

function store() {
  return getStore({ name: 'weekly-report', consistency: 'strong' })
}

const sentKey = (weekStart: string) => `sent/${weekStart}`

/** True only where no Blobs store exists (local dev, tests) — never for a store that is merely failing. */
const noStoreHere = (error: unknown): boolean =>
  error instanceof Error && error.name === 'MissingBlobsEnvironmentError'

const totalOrNull = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0)

function isSentRecord(value: unknown): value is SentRecord {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.sentAt === 'string' &&
    totalOrNull(record.visits) &&
    totalOrNull(record.pageViews)
  )
}

/** The week's record, or null when it was never sent. Throws when the store cannot say. */
export async function readSent(weekStart: string): Promise<SentRecord | null> {
  try {
    const entry: unknown = await store().get(sentKey(weekStart), { type: 'json' })
    return isSentRecord(entry) ? entry : null
  } catch (error) {
    if (!noStoreHere(error)) throw error
    return devSent.get(weekStart) ?? null
  }
}

/** Throws when the week could not be remembered. */
export async function markSent(weekStart: string, record: SentRecord): Promise<void> {
  try {
    await store().setJSON(sentKey(weekStart), record)
  } catch (error) {
    if (!noStoreHere(error)) throw error
    devSent.set(weekStart, record)
  }
}

/** Takes a week's record back (its send failed). Throws when it could not. */
export async function forgetSent(weekStart: string): Promise<void> {
  try {
    await store().delete(sentKey(weekStart))
  } catch (error) {
    if (!noStoreHere(error)) throw error
    devSent.delete(weekStart)
  }
}
