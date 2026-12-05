import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PATH_LIMIT,
  cloudflareQuery,
  fetchCloudflareWeek,
  parseCloudflare,
} from './cloudflare'
import { weekStarting } from './week'

const ACCOUNT = '0123456789abcdef0123456789abcdef'
const TOKEN = 'test-token-not-a-real-one'
const WEEK = weekStarting('2026-11-30')

const goodBody = () => ({
  data: {
    viewer: {
      accounts: [
        {
          byDay: [
            {
              count: 12,
              sum: { visits: 5 },
              avg: { sampleInterval: 1 },
              dimensions: { date: '2026-11-30' },
            },
            {
              count: 8,
              sum: { visits: 3 },
              avg: { sampleInterval: 1 },
              dimensions: { date: '2026-12-02' },
            },
          ],
          byPath: [
            { count: 11, dimensions: { requestPath: '/' } },
            { count: 6, dimensions: { requestPath: '/discover' } },
            { count: 3, dimensions: { requestPath: '/radiohead' } },
          ],
          byCountry: [
            { count: 14, sum: { visits: 6 }, dimensions: { countryName: 'US' } },
            { count: 6, sum: { visits: 2 }, dimensions: { countryName: 'NZ' } },
          ],
          byReferrer: [
            { count: 9, sum: { visits: 5 }, dimensions: { refererHost: '' } },
            { count: 4, sum: { visits: 3 }, dimensions: { refererHost: 'example.org' } },
            { count: 7, sum: { visits: 0 }, dimensions: { refererHost: 'earclef.com' } },
          ],
        },
      ],
    },
  },
  errors: null,
})

const answering = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as typeof fetch

test('the question names the account, the site, the week and leaves bots out', () => {
  const query = cloudflareQuery({
    accountTag: ACCOUNT,
    host: 'earclef.com',
    from: '2026-11-30T00:00:00.000Z',
    until: '2026-12-07T00:00:00.000Z',
  })
  assert.match(query, /rumPageloadEventsAdaptiveGroups/)
  assert.ok(query.includes(`accountTag: "${ACCOUNT}"`))
  assert.ok(query.includes('requestHost: "earclef.com"'))
  assert.ok(query.includes('datetime_geq: "2026-11-30T00:00:00.000Z"'))
  assert.ok(query.includes('datetime_lt: "2026-12-07T00:00:00.000Z"'))
  assert.ok(query.includes('bot: 0'))
})

test('nothing but a plain account id, host and instant can enter the question', () => {
  const good = {
    accountTag: ACCOUNT,
    host: 'earclef.com',
    from: '2026-11-30T00:00:00.000Z',
    until: '2026-12-07T00:00:00.000Z',
  }
  assert.throws(() => cloudflareQuery({ ...good, accountTag: 'abc"} ) { x' }))
  assert.throws(() => cloudflareQuery({ ...good, host: 'earclef.com" }, { bot: 1' }))
  assert.throws(() => cloudflareQuery({ ...good, from: 'last week' }))
})

test('an answer becomes plain per-day, per-page, per-country and per-site totals', () => {
  const week = parseCloudflare(goodBody())
  assert.deepEqual(week.days, [
    { day: '2026-11-30', visits: 5, pageViews: 12 },
    { day: '2026-12-02', visits: 3, pageViews: 8 },
  ])
  assert.deepEqual(week.paths, [
    { path: '/', pageViews: 11 },
    { path: '/discover', pageViews: 6 },
    { path: '/radiohead', pageViews: 3 },
  ])
  assert.equal(week.pathsComplete, true)
  assert.deepEqual(week.countries, [
    { name: 'US', visits: 6 },
    { name: 'NZ', visits: 2 },
  ])
  // A site that sent no visits (the site itself) is not a sender.
  assert.deepEqual(week.referrers, [
    { host: '', visits: 5 },
    { host: 'example.org', visits: 3 },
  ])
  assert.equal(week.estimatedPageViews, 0)
})

test('page views Cloudflare worked out from a sample are counted, day by day', () => {
  // An old week: each record stands for ten page views, so 2 of the 20 were recorded.
  const old = goodBody()
  const oldDay = old.data.viewer.accounts[0].byDay[0]
  oldDay.count = 20
  oldDay.avg.sampleInterval = 10
  assert.equal(parseCloudflare(old).estimatedPageViews, 18)

  // A recent busy day: 78 records stand for 80 page views, so 2 were worked out.
  const recent = goodBody()
  const busyDay = recent.data.viewer.accounts[0].byDay[0]
  busyDay.count = 80
  busyDay.avg.sampleInterval = 80 / 78
  assert.equal(parseCloudflare(recent).estimatedPageViews, 2)
})

test('estimates on several days add up, and odd figures never go below one record', () => {
  const body = goodBody()
  const [first, second] = body.data.viewer.accounts[0].byDay
  first.count = 20
  first.avg.sampleInterval = 10
  second.count = 80
  second.avg.sampleInterval = 80 / 78
  assert.equal(parseCloudflare(body).estimatedPageViews, 18 + 2)

  // Three page views said to stand ten to a record: one record, two worked out.
  first.count = 3
  // Less than one page view to a record cannot be; taken as counted.
  second.avg.sampleInterval = 0.5
  assert.equal(parseCloudflare(body).estimatedPageViews, 2)
})

test('a day Cloudflare says nothing about sampling for is taken as counted', () => {
  const body = goodBody()
  const day = body.data.viewer.accounts[0].byDay[0] as { avg?: unknown }
  delete day.avg
  assert.equal(parseCloudflare(body).estimatedPageViews, 0)
})

test('sampling and a full page list are both reported, never hidden', () => {
  const body = goodBody()
  const account = body.data.viewer.accounts[0]
  account.byDay[0].avg.sampleInterval = 10
  account.byPath = Array.from({ length: PATH_LIMIT }, (_, index) => ({
    count: 1,
    dimensions: { requestPath: `/a/${index}` },
  }))
  const week = parseCloudflare(body)
  assert.ok(week.estimatedPageViews > 0)
  assert.equal(week.pathsComplete, false)
})

test('an error or an unexpected shape is refused with its reason', () => {
  assert.throws(
    () => parseCloudflare({ data: null, errors: [{ message: 'unknown field "visits"' }] }),
    /unknown field "visits"/,
  )
  assert.throws(() => parseCloudflare({ data: { viewer: { accounts: [] } } }), /no account/i)
  assert.throws(() => parseCloudflare('nope'))
  const wrongNumbers = goodBody()
  ;(wrongNumbers.data.viewer.accounts[0].byDay[0] as { count: unknown }).count = 'many'
  assert.throws(() => parseCloudflare(wrongNumbers))
})

test('without a key and account id nothing is asked', async () => {
  let asked = 0
  const fetcher = (async () => {
    asked++
    return new Response('{}')
  }) as typeof fetch
  assert.deepEqual(await fetchCloudflareWeek(WEEK, {}, fetcher), { status: 'not-configured' })
  assert.deepEqual(
    await fetchCloudflareWeek(WEEK, { CLOUDFLARE_API_TOKEN: TOKEN }, fetcher),
    { status: 'not-configured' },
  )
  assert.equal(asked, 0)
})

test('a good answer comes back as the week', async () => {
  let sentAuthorization = ''
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    sentAuthorization = new Headers(init?.headers).get('authorization') ?? ''
    return new Response(JSON.stringify(goodBody()))
  }) as typeof fetch
  const result = await fetchCloudflareWeek(
    WEEK,
    { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT },
    fetcher,
  )
  assert.equal(result.status, 'ok')
  assert.equal(sentAuthorization, `Bearer ${TOKEN}`)
})

test('silence or an error is a stated failure, and the key never appears in it', async () => {
  const env = { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT }
  let attempts = 0
  const silent = (async () => {
    attempts++
    throw new Error(`connect failed with ${TOKEN}`)
  }) as typeof fetch
  const noAnswer = await fetchCloudflareWeek(WEEK, env, silent)
  assert.equal(noAnswer.status, 'failed')
  assert.ok(attempts > 1, 'a silent Cloudflare is asked again')
  assert.ok(!JSON.stringify(noAnswer).includes(TOKEN))

  const refused = await fetchCloudflareWeek(
    WEEK,
    env,
    answering({ data: null, errors: [{ message: 'not authorized' }] }),
  )
  assert.equal(refused.status, 'failed')
  assert.match(JSON.stringify(refused), /not authorized/)

  const badAccount = await fetchCloudflareWeek(
    WEEK,
    { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: 'not an id' },
    answering(goodBody()),
  )
  assert.equal(badAccount.status, 'failed')
})
