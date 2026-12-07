import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runWeeklyReport, type RunDeps, type SentRecord } from './run'
import { buildReport, type WeeklyReport } from './summary'
import type { CloudflareResult } from './cloudflare'
import { weekStarting, type ReportWeek } from './week'

const okCloudflare: CloudflareResult = {
  status: 'ok',
  data: {
    days: [{ day: '2026-11-30', visits: 4, pageViews: 9 }],
    paths: [{ path: '/', pageViews: 9 }],
    pathsComplete: true,
    countries: [],
    referrers: [],
    estimatedPageViews: 0,
  },
}
const silentCloudflare: CloudflareResult = {
  status: 'failed',
  reason: 'Cloudflare did not answer',
}

/** What can go wrong around a run; each test switches on what it needs. */
interface World {
  recipient: string | null
  cloudflare: CloudflareResult
  counterReadable: boolean
  sendWorks: boolean
  storeReadable: boolean
  storeWritable: boolean
  storeForgets: boolean
}

const reportFor = (week: ReportWeek, world: World): WeeklyReport =>
  buildReport({
    week,
    cloudflare: world.cloudflare,
    tally: world.counterReadable ? week.days.map((day) => ({ day, totals: {} })) : null,
    previousTally: week.days.map((day) => ({ day, totals: {} })),
    accountDates: [],
    previousCloudflare: null,
  })

const harness = (over: Partial<World> = {}) => {
  const world: World = {
    recipient: 'owner@example.org',
    cloudflare: okCloudflare,
    counterReadable: true,
    sendWorks: true,
    storeReadable: true,
    storeWritable: true,
    storeForgets: true,
    ...over,
  }
  const sent: { to: string; subject: string; text: string; html?: string }[] = []
  const marks = new Map<string, SentRecord>()
  const gathered: string[] = []
  const deps: RunDeps = {
    recipient: () => world.recipient,
    readSent: async (weekStart) => {
      if (!world.storeReadable) throw new Error('the store did not answer')
      return marks.get(weekStart) ?? null
    },
    markSent: async (weekStart, record) => {
      if (!world.storeWritable) throw new Error('the store refused the write')
      marks.set(weekStart, record)
    },
    forgetSent: async (weekStart) => {
      if (!world.storeForgets) throw new Error('the store refused the delete')
      marks.delete(weekStart)
    },
    gather: async (week) => {
      gathered.push(week.start)
      return reportFor(week, world)
    },
    send: async (message) => {
      if (!world.sendWorks) return false
      sent.push(message)
      return true
    },
  }
  return { world, deps, sent, marks, gathered }
}

const FIRST_TRY = new Date('2026-12-07T00:15:00Z')
const SECOND_TRY = new Date('2026-12-07T01:15:00Z')
const THIRD_TRY = new Date('2026-12-07T06:15:00Z')

test('the summary for the week just ended is sent and remembered', async () => {
  const run = harness()
  const result = await runWeeklyReport(FIRST_TRY, run.deps)
  assert.equal(result.outcome, 'sent')
  assert.equal(result.week.start, '2026-11-30')
  assert.equal(run.sent.length, 1)
  assert.equal(run.sent[0].to, 'owner@example.org')
  assert.equal(run.sent[0].subject, 'Ear Clef weekly summary: 2026-11-30 to 2026-12-06')
  assert.match(run.sent[0].text, /^EAR CLEF WEEKLY SUMMARY\n/)
  // The visual version rides along, with the plain layout inside it too.
  assert.ok(run.sent[0].html?.includes('EAR CLEF WEEKLY SUMMARY\nformat: 1\n'))
  // What it reported is kept, so next week's "previous week" matches this email.
  assert.deepEqual(run.marks.get('2026-11-30'), {
    sentAt: FIRST_TRY.toISOString(),
    visits: 4,
    pageViews: 9,
  })
})

test('the later tries of the same Monday send nothing more', async () => {
  const run = harness()
  assert.equal((await runWeeklyReport(FIRST_TRY, run.deps)).outcome, 'sent')
  assert.equal((await runWeeklyReport(SECOND_TRY, run.deps)).outcome, 'already-sent')
  assert.equal((await runWeeklyReport(THIRD_TRY, run.deps)).outcome, 'already-sent')
  assert.equal(run.sent.length, 1)
  assert.equal(run.gathered.length, 1)
})

test('with no recipient set nothing is gathered or sent', async () => {
  const run = harness({ recipient: null })
  assert.equal((await runWeeklyReport(FIRST_TRY, run.deps)).outcome, 'no-recipient')
  assert.equal(run.sent.length, 0)
  assert.equal(run.gathered.length, 0)
})

test('the first try waits for a silent Cloudflare; the next sends what it has', async () => {
  const run = harness({ cloudflare: silentCloudflare })
  assert.equal((await runWeeklyReport(FIRST_TRY, run.deps)).outcome, 'waiting-for-sources')
  assert.equal(run.sent.length, 0)
  assert.equal(run.marks.size, 0)

  assert.equal((await runWeeklyReport(SECOND_TRY, run.deps)).outcome, 'sent')
  assert.equal(run.sent.length, 1)
  assert.match(run.sent[0].text, /\nvisits: not available\n/)
  assert.equal(run.marks.get('2026-11-30')?.visits, null)
})

test('a silent Cloudflare that answers by the next try is in the email', async () => {
  const run = harness({ cloudflare: silentCloudflare })
  assert.equal((await runWeeklyReport(FIRST_TRY, run.deps)).outcome, 'waiting-for-sources')
  run.world.cloudflare = okCloudflare
  assert.equal((await runWeeklyReport(SECOND_TRY, run.deps)).outcome, 'sent')
  assert.match(run.sent[0].text, /\nvisits: 4\n/)
})

test('the first try waits for an unreadable counter too', async () => {
  const run = harness({ counterReadable: false })
  assert.equal((await runWeeklyReport(FIRST_TRY, run.deps)).outcome, 'waiting-for-sources')
  assert.equal(run.sent.length, 0)
  assert.equal((await runWeeklyReport(SECOND_TRY, run.deps)).outcome, 'sent')
  assert.match(run.sent[0].text, /\nplays: not available\n/)
})

test('a missing Cloudflare key is not waited for', async () => {
  const run = harness({ cloudflare: { status: 'not-configured' } })
  assert.equal((await runWeeklyReport(FIRST_TRY, run.deps)).outcome, 'sent')
})

test('a send that fails is not remembered, so the next try sends it', async () => {
  const run = harness({ sendWorks: false })
  assert.equal((await runWeeklyReport(FIRST_TRY, run.deps)).outcome, 'send-failed')
  assert.equal(run.marks.size, 0)
  run.world.sendWorks = true
  assert.equal((await runWeeklyReport(SECOND_TRY, run.deps)).outcome, 'sent')
  assert.equal(run.sent.length, 1)
})

test('when the store cannot say whether the week was sent, nothing is sent on a guess', async () => {
  const run = harness({ storeReadable: false })
  await assert.rejects(runWeeklyReport(FIRST_TRY, run.deps), /did not answer/)
  assert.equal(run.sent.length, 0)
  assert.equal(run.gathered.length, 0)
})

test('a week that cannot be remembered is not sent, so it can never go twice', async () => {
  const run = harness({ storeWritable: false })
  await assert.rejects(runWeeklyReport(FIRST_TRY, run.deps), /refused the write/)
  assert.equal(run.sent.length, 0)
  // The store recovers: the next try sends it, once.
  run.world.storeWritable = true
  assert.equal((await runWeeklyReport(SECOND_TRY, run.deps)).outcome, 'sent')
  assert.equal((await runWeeklyReport(THIRD_TRY, run.deps)).outcome, 'already-sent')
  assert.equal(run.sent.length, 1)
})

test('a failed send whose mark cannot be taken back is reported, not passed over', async () => {
  const run = harness({ sendWorks: false, storeForgets: false })
  await assert.rejects(runWeeklyReport(FIRST_TRY, run.deps), /will not be retried/)
})

test('a specific week can be asked for by its Monday', async () => {
  const run = harness()
  const result = await runWeeklyReport(FIRST_TRY, run.deps, weekStarting('2026-11-23'))
  assert.equal(result.week.start, '2026-11-23')
  assert.equal(run.sent[0].subject, 'Ear Clef weekly summary: 2026-11-23 to 2026-11-29')
})
