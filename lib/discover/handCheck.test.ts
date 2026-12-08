/**
 * A pick whose songs play only from the artist's own group's Topic
 * channel is hand-checked before it is stocked (owner, Dec 8 2026). The
 * mark is kept ON the waiting pick, so a pick verified in one refresh
 * and uploaded in a later one is never stocked unchecked.
 *   node --import ./scripts/test/resolve-ts.mjs --test lib/discover/handCheck.test.ts
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forUpload, markHandChecked, needsHandCheck, withoutGroupSongs } from './handCheck.ts'

const song = (videoId: string, uploader: string) => ({ videoId, title: videoId, uploadTitle: videoId, kind: 'audio', source: 'discogs', uploader })

test('a marked pick waits until it is hand-checked', () => {
  const pick = { name: 'Joe Henderson', mbid: 'm', groupChannels: ['Joe Henderson Quintet - Topic'] }
  assert.equal(needsHandCheck(pick), true)
  const checked = markHandChecked(pick, '2026-12-08')
  assert.equal(needsHandCheck(checked), false)
  assert.equal(pick.groupChannels.length, 1) // the input is not changed
  assert.equal('handChecked' in pick, false)
})

test('an unmarked pick never waits', () => {
  assert.equal(needsHandCheck({ name: 'Mipso', mbid: 'x' }), false)
  assert.equal(needsHandCheck({ name: 'Mipso', mbid: 'x', groupChannels: [] }), false)
})

test('the marks never leave the machine', () => {
  const sent = forUpload({ name: 'Joe Henderson', mbid: 'm', groupChannels: ['A - Topic'], handChecked: '2026-12-08' })
  assert.deepEqual(sent, { name: 'Joe Henderson', mbid: 'm' })
})

test('enrich leaves out songs from a group channel, and says how many', () => {
  const more = [song('a', 'Joe Henderson Quintet - Topic'), song('b', 'Blue Note Records'), song('c', 'Joe Henderson Quintet - Topic')]
  const out = withoutGroupSongs(more, ['Joe Henderson Quintet - Topic'])
  assert.deepEqual(out.more.map((entry) => entry.videoId), ['b'])
  assert.equal(out.leftOut, 2)
  assert.equal(withoutGroupSongs(more, []).more.length, 3)
})
