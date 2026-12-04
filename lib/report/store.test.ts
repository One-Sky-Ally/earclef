import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forgetSent, markSent, readSent } from './store'

// The test run has no Blobs store, like local dev: these go through the
// in-memory stand-in, which is only reached when the library says the
// store is missing here (any other failure must surface, not be hidden).
test('a remembered week is read back, and can be taken back', async () => {
  const week = '2026-11-30'
  assert.equal(await readSent(week), null)
  const record = { sentAt: '2026-12-07T00:15:00.000Z', visits: 12, pageViews: 30 }
  await markSent(week, record)
  assert.deepEqual(await readSent(week), record)
  assert.equal(await readSent('2026-11-23'), null)
  await forgetSent(week)
  assert.equal(await readSent(week), null)
})
