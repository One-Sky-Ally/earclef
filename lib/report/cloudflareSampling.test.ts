import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  measureSampling,
  parseSampling,
  samplingQuery,
  samplingWindows,
} from './cloudflareSampling'

const ACCOUNT = '0123456789abcdef0123456789abcdef'
const TOKEN = 'test-token-not-a-real-one'
const ENV = { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT }
/** The first Monday try, fifteen minutes after a week ends. */
const NOW = new Date('2026-12-07T00:15:00.000Z')

const answer = (rows: unknown[]) => ({ data: { viewer: { accounts: [{ window: rows }] } }, errors: null })
const row = (count: number, visits: number, sampleInterval: number) => ({
  count,
  sum: { visits },
  avg: { sampleInterval },
})

const askedFrom = (init?: RequestInit): string => {
  const query = String(JSON.parse(String(init?.body)).query)
  return /datetime_geq: "([^"]+)"/.exec(query)?.[1] ?? ''
}

test('the windows include the week exactly as each Monday try asks for it', () => {
  const windows = samplingWindows(NOW)
  const tries = windows.filter((window) => window.label.startsWith('7 days ending'))
  assert.deepEqual(
    tries.map(({ from, until }) => ({ from, until })),
    [
      { from: '2026-11-30T00:00:00.000Z', until: '2026-12-07T00:00:00.000Z' },
      { from: '2026-11-29T23:00:00.000Z', until: '2026-12-06T23:00:00.000Z' },
      { from: '2026-11-29T18:00:00.000Z', until: '2026-12-06T18:00:00.000Z' },
    ],
  )
})

test('the windows reach back to either side of seven days, and take recent days one at a time', () => {
  const windows = samplingWindows(NOW)
  const reaching = windows.filter((window) => window.label.endsWith('ago to now'))
  assert.ok(reaching.every((window) => window.until === NOW.toISOString()))
  const starts = reaching.map((window) => window.from)
  assert.ok(starts.includes('2026-11-30T00:30:00.000Z'), 'just inside seven days')
  assert.ok(starts.includes('2026-11-30T00:15:00.000Z'), 'seven days to the minute')
  assert.ok(starts.includes('2026-11-29T00:15:00.000Z'), 'eight days')

  const days = windows.filter((window) => window.label.startsWith('the UTC day'))
  assert.equal(days.length, 9)
  assert.deepEqual(days[0], {
    label: 'the UTC day 2026-12-06 alone',
    from: '2026-12-06T00:00:00.000Z',
    until: '2026-12-07T00:00:00.000Z',
  })
  assert.equal(days[8].label, 'the UTC day 2026-11-28 alone')
})

test('every window has its own label and runs forward in time', () => {
  const windows = samplingWindows(NOW)
  assert.equal(new Set(windows.map((window) => window.label)).size, windows.length)
  assert.ok(windows.every((window) => window.from < window.until))
})

test('the question asks for one total over the window, with bots left out', () => {
  const query = samplingQuery({
    accountTag: ACCOUNT,
    host: 'earclef.com',
    from: '2026-11-30T00:00:00.000Z',
    until: '2026-12-07T00:00:00.000Z',
  })
  assert.ok(query.includes(`accountTag: "${ACCOUNT}"`))
  assert.ok(query.includes('datetime_geq: "2026-11-30T00:00:00.000Z"'))
  assert.ok(query.includes('datetime_lt: "2026-12-07T00:00:00.000Z"'))
  assert.ok(query.includes('requestHost: "earclef.com"'))
  assert.ok(query.includes('bot: 0'))
  assert.ok(query.includes('limit: 1'))
  assert.ok(query.includes('avg { sampleInterval }'))
  assert.ok(!query.includes('dimensions'), 'no breakdown — a single total')
})

test('nothing but a plain instant can be written into the question', () => {
  assert.throws(() =>
    samplingQuery({
      accountTag: ACCOUNT,
      host: 'earclef.com',
      from: '2026-11-30" } evil',
      until: '2026-12-07T00:00:00.000Z',
    }),
  )
})

test('an answer is read as page views, visits and how it was sampled', () => {
  assert.deepEqual(parseSampling(answer([row(183, 41, 1)])), {
    pageViews: 183,
    visits: 41,
    sampleInterval: 1,
  })
  assert.deepEqual(parseSampling(answer([row(180, 40, 10)])), {
    pageViews: 180,
    visits: 40,
    sampleInterval: 10,
  })
})

test('a window with no page views has nothing to judge the sampling by', () => {
  const nothing = { pageViews: 0, visits: 0, sampleInterval: null }
  assert.deepEqual(parseSampling(answer([])), nothing)
  assert.deepEqual(parseSampling(answer([row(0, 0, 0)])), nothing)
})

test('page views with no word on sampling are marked unknown, never empty', async () => {
  const unsaid = (async () =>
    new Response(JSON.stringify(answer([{ count: 12, sum: { visits: 4 } }])))) as typeof fetch
  const result = await measureSampling(NOW, ENV, unsaid)
  assert.ok(result.status === 'ok' && result.windows.every((w) => w.verdict === 'unknown'))
  assert.ok(result.status === 'ok' && result.windows.every((w) => w.pageViews === 12))
})

test("Cloudflare's own error is passed on, not read as a count", () => {
  assert.throws(
    () => parseSampling({ data: null, errors: [{ message: 'unknown field' }] }),
    /unknown field/,
  )
})

test('each window is marked exact or an estimate by what Cloudflare said', async () => {
  const boundary = '2026-11-30T00:15:00.000Z'
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    const exact = askedFrom(init) >= boundary
    return new Response(JSON.stringify(answer([exact ? row(183, 41, 1) : row(180, 40, 10)])))
  }) as typeof fetch
  const result = await measureSampling(NOW, ENV, fetcher)
  assert.equal(result.status, 'ok')
  if (result.status !== 'ok') return
  assert.equal(result.askedAt, NOW.toISOString())
  assert.equal(result.windows.length, samplingWindows(NOW).length)
  const byLabel = new Map(result.windows.map((window) => [window.label, window]))
  assert.equal(byLabel.get('7 days ending 15 min ago')?.verdict, 'estimate')
  assert.equal(byLabel.get('7 days ending 15 min ago')?.sampleInterval, 10)
  assert.equal(byLabel.get('the UTC day 2026-12-06 alone')?.verdict, 'exact')
  assert.equal(byLabel.get('the UTC day 2026-12-06 alone')?.pageViews, 183)
})

test('one stretch that gets no answer does not cost the others theirs', async () => {
  const lost = '2026-12-06T00:00:00.000Z'
  let asked = 0
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    asked += 1
    if (askedFrom(init) === lost) throw new Error('offline')
    return new Response(JSON.stringify(answer([row(183, 41, 1)])))
  }) as typeof fetch
  const result = await measureSampling(NOW, ENV, fetcher)
  assert.equal(result.status, 'ok')
  if (result.status !== 'ok') return
  const unanswered = result.windows.filter((window) => window.verdict === 'no-answer')
  assert.deepEqual(
    unanswered.map((window) => window.label),
    ['the UTC day 2026-12-06 alone'],
  )
  assert.ok(result.windows.filter((w) => w !== unanswered[0]).every((w) => w.verdict === 'exact'))
  assert.equal(asked, result.windows.length, 'each stretch is asked once, with no second try')
})

test('an answer in a form that cannot be read is not blamed on Cloudflare refusing', async () => {
  const odd = (async () => new Response(JSON.stringify({ data: { viewer: {} } }))) as typeof fetch
  const result = await measureSampling(NOW, ENV, odd)
  assert.ok(result.status === 'ok' && result.windows.every((w) => w.verdict === 'unreadable'))

  const badAccount = { ...ENV, CLOUDFLARE_ACCOUNT_ID: 'not-an-account-id' }
  const never = (async () => {
    throw new Error('must not be called')
  }) as typeof fetch
  const unasked = await measureSampling(NOW, badAccount, never)
  assert.ok(unasked.status === 'ok' && unasked.windows.every((w) => w.verdict === 'unreadable'))
})

test('an empty window, a silent Cloudflare and a refusal are each said plainly', async () => {
  const empty = (async () => new Response(JSON.stringify(answer([])))) as typeof fetch
  const quiet = await measureSampling(NOW, ENV, empty)
  assert.ok(quiet.status === 'ok' && quiet.windows.every((w) => w.verdict === 'no-page-views'))

  const offline = (async () => {
    throw new Error('offline')
  }) as typeof fetch
  const silent = await measureSampling(NOW, ENV, offline)
  assert.ok(silent.status === 'ok' && silent.windows.every((w) => w.verdict === 'no-answer'))
  assert.ok(silent.status === 'ok' && silent.windows.every((w) => w.pageViews === null))

  const refusing = (async () =>
    new Response(
      JSON.stringify({ data: null, errors: [{ message: `bad key ${TOKEN}` }] }),
    )) as typeof fetch
  const refused = await measureSampling(NOW, ENV, refusing)
  assert.ok(refused.status === 'ok' && refused.windows.every((w) => w.verdict === 'refused'))
  assert.ok(refused.status === 'ok' && refused.windows.every((w) => !w.detail?.includes(TOKEN)))
})

test('without a key nothing is asked', async () => {
  const never = (async () => {
    throw new Error('must not be called')
  }) as typeof fetch
  assert.deepEqual(await measureSampling(NOW, {}, never), { status: 'not-configured' })
})
