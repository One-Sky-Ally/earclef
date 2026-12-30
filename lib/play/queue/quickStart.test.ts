import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { VideoFacts } from '../channelSongs'
import type { DiscogsVideoRow } from '../discogsVideos'
import { datedLeads, dealLeads, quickStart, type QuickSources } from './quickStart'

const RAVI = { id: 'ravi', name: 'Ravi Shankar' }
const LATA = { id: 'lata', name: 'Lata Mangeshkar' }

const facts = (rows: [id: string, title: string, channel: string][]) => ({
  playable: new Set(rows.map(([id]) => id)),
  meta: new Map<string, VideoFacts>(rows.map(([id, title, channelTitle]) => [id, { title, channelTitle }])),
})

function sources(over: Partial<QuickSources> & { rows?: Record<string, DiscogsVideoRow[]> } = {}): QuickSources {
  return {
    cached: async () => ({ kind: 'miss' }),
    readySongs: () => [],
    leads: async (id) => datedLeads(over.rows?.[id] ?? [], 1950, null, '').filter((lead) => lead.era === 'in-era' || lead.era === 'check'),
    otherLeads: async (id) => datedLeads(over.rows?.[id] ?? [], 1950, null, ''),
    videoFacts: async () => facts([]),
    recordingYears: async () => new Map(),
    ...over,
  }
}

const never = async (): Promise<never> => {
  throw new Error('must not be asked')
}

test('songs verified earlier answer without YouTube or MusicBrainz', async () => {
  const answer = await quickStart(
    [RAVI, LATA, { id: 'c', name: 'C' }],
    1950,
    sources({
      cached: async ({ id }) =>
        id === 'ravi'
          ? { kind: 'serve', tracks: [{ videoId: 'v1', title: 'Raga', source: 'channel', era: 'in-era', eraTitle: 'Raga' }] }
          : { kind: 'miss' },
      readySongs: (id) => (id === 'ravi' ? [] : [[`${id}-song`, 'Aayega', 1955]]),
      videoFacts: never,
      recordingYears: never,
    }),
    3000,
  )
  assert.deepEqual(answer.ready.map(({ id }) => id), ['ravi', 'lata', 'c'])
  assert.deepEqual(answer.settled, ['ravi'])
})

test('a ready song from another decade is not offered as this one', async () => {
  const answer = await quickStart([LATA], 1950, sources({ readySongs: () => [['v', 'Song Name', 1972]] }), 3000)
  assert.deepEqual(answer.ready, [])
})

test('a Discogs-only lead plays when the uploader is the artist, and not otherwise', async () => {
  const rows = { ravi: [['a', 'Morning Raga', 1957, 'd']], lata: [['b', 'Evening Song', 1957, 'd']] } as Record<string, DiscogsVideoRow[]>
  const answer = await quickStart(
    [RAVI, LATA],
    1950,
    sources({
      rows,
      videoFacts: async () => facts([['a', 'Morning Raga', 'Ravi Shankar - Topic'], ['b', 'Evening Song', 'Old Records Fan']]),
      recordingYears: never,
    }),
    3000,
  )
  assert.deepEqual(answer.ready.map(({ id }) => id), ['ravi'])
  assert.deepEqual(answer.settled, [])
  assert.deepEqual(answer.likely, ['ravi', 'lata'])
})

test('a MusicBrainz title is in-era only when MusicBrainz dates it there', async () => {
  const run = (year: number | null) =>
    quickStart(
      [RAVI],
      1950,
      sources({
        rows: { ravi: [['a', 'Morning Raga', 1957, 'm']] },
        videoFacts: async () => facts([['a', 'Morning Raga', 'Ravi Shankar']]),
        recordingYears: async () => new Map(year ? [['morning raga', year]] : []),
      }),
      3000,
    )
  assert.equal((await run(1956)).ready[0]?.tracks[0].era, 'in-era')
  assert.deepEqual((await run(1968)).ready, [])
  assert.deepEqual((await run(null)).ready, [])
})

test('with nothing for the year, other years come back rated as such', async () => {
  const answer = await quickStart(
    [RAVI],
    1950,
    sources({ rows: { ravi: [['a', 'Morning Raga', 1995, 'd']] }, videoFacts: async () => facts([['a', 'Morning Raga', 'Ravi Shankar']]) }),
    3000,
  )
  assert.equal(answer.ready[0].tracks[0].era, 'catalog')
})

test('artists already known to need a search spend no YouTube call', async () => {
  const answer = await quickStart(
    [RAVI],
    1950,
    sources({ cached: async () => ({ kind: 'deferred' }), rows: { ravi: [['a', 'Morning Raga', 1957, 'd']] }, videoFacts: never }),
    3000,
  )
  assert.deepEqual(answer, { ready: [], settled: [], likely: [] })
})

test('a source that hangs cannot hold the answer past its budget', async () => {
  const started = Date.now()
  await quickStart(
    [RAVI],
    1950,
    sources({ cached: () => new Promise(() => {}), rows: { ravi: [['a', 'Morning Raga', 1957, 'd']] }, videoFacts: () => new Promise(() => {}) }),
    900,
  )
  assert.ok(Date.now() - started < 1500)
})

test('corrected songs move, never copy; name-only titles identify nothing', () => {
  const dating = { s: { 'morning raga': 1964 }, a: {} }
  assert.deepEqual(datedLeads([['a', 'Morning Raga', 1996, 'm']], 1990, dating, 'Ravi Shankar'), [])
  assert.equal(datedLeads([['a', 'Morning Raga', 1996, 'm']], 1960, dating, 'Ravi Shankar')[0].era, 'in-era')
  assert.deepEqual(datedLeads([['a', 'Ravi Shankar', 1957, 'd']], 1950, null, 'Ravi Shankar'), [])
})

test('leads are dealt across artists before going deep on one', () => {
  const lead = (videoId: string) => ({ videoId, work: videoId, era: 'in-era' as const })
  const dealt = dealLeads(
    [{ artist: RAVI, leads: [lead('r1'), lead('r2')] }, { artist: LATA, leads: [lead('l1')] }],
    () => true,
    3,
  )
  assert.deepEqual(dealt.map((entry) => entry.lead.videoId), ['r1', 'l1', 'r2'])
})
