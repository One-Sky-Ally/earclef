import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { sendOwnerSummary } from './email'

const TEXT = 'EAR CLEF WEEKLY SUMMARY\nformat: 1\n'

/**
 * Stands in for Resend: keeps what was posted and answers each post
 * with the next status in turn (the last one from then on). A status of
 * 0 is no answer at all.
 */
function resend(t: TestContext, ...statuses: number[]) {
  const posted: Record<string, unknown>[] = []
  const answers = statuses.length > 0 ? statuses : [200]
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    const status = answers[Math.min(posted.length, answers.length - 1)]
    posted.push(JSON.parse(String(init?.body)))
    if (status === 0) throw new Error('offline')
    return new Response('{}', { status })
  })
  const before = process.env.RESEND_API_KEY
  process.env.RESEND_API_KEY = 'test-key-not-a-real-one'
  t.after(() => {
    if (before === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = before
  })
  return posted
}

test('the owner summary goes out with its plain text and its visual version', async (t) => {
  const posted = resend(t)
  const sent = await sendOwnerSummary({
    to: 'owner@example.org',
    subject: 'Ear Clef weekly summary',
    text: TEXT,
    html: '<!doctype html><p>visual</p>',
  })
  assert.equal(sent, true)
  assert.equal(posted.length, 1)
  assert.equal(posted[0].text, TEXT)
  assert.equal(posted[0].html, '<!doctype html><p>visual</p>')
  assert.deepEqual(posted[0].to, ['owner@example.org'])
})

test('without a visual version the email is plain text alone', async (t) => {
  const posted = resend(t)
  await sendOwnerSummary({ to: 'owner@example.org', subject: 'Ear Clef weekly summary', text: TEXT })
  assert.equal(posted[0].text, TEXT)
  assert.ok(!('html' in posted[0]))
})

const SUMMARY = { to: 'owner@example.org', subject: 'Ear Clef weekly summary', text: TEXT }

test('if the visual version is refused, the summary goes out again as plain text alone', async (t) => {
  t.mock.method(console, 'error', () => {})
  const posted = resend(t, 422, 200)
  const sent = await sendOwnerSummary({ ...SUMMARY, html: '<p>visual</p>' })
  assert.equal(sent, true)
  assert.equal(posted.length, 2)
  assert.equal(posted[0].html, '<p>visual</p>')
  assert.ok(!('html' in posted[1]))
  assert.equal(posted[1].text, TEXT)
})

test('a summary refused both ways is reported as not sent', async (t) => {
  t.mock.method(console, 'error', () => {})
  const posted = resend(t, 422)
  assert.equal(await sendOwnerSummary({ ...SUMMARY, html: '<p>visual</p>' }), false)
  assert.equal(posted.length, 2)
})

test('a plain summary that is refused is not posted a second time', async (t) => {
  t.mock.method(console, 'error', () => {})
  const posted = resend(t, 422)
  assert.equal(await sendOwnerSummary(SUMMARY), false)
  assert.equal(posted.length, 1)
})

test('when Resend does not answer or is failing, nothing is posted twice', async (t) => {
  // The email may have gone out all the same; the Monday schedule has its own later tries.
  t.mock.method(console, 'error', () => {})
  const silent = resend(t, 0)
  assert.equal(await sendOwnerSummary({ ...SUMMARY, html: '<p>visual</p>' }), false)
  assert.equal(silent.length, 1)
})

test('a failing Resend is not asked again with plain text', async (t) => {
  t.mock.method(console, 'error', () => {})
  const failing = resend(t, 503)
  assert.equal(await sendOwnerSummary({ ...SUMMARY, html: '<p>visual</p>' }), false)
  assert.equal(failing.length, 1)
})
