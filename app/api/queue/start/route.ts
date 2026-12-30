import { NextResponse } from 'next/server'
import { RG_DATING_VERSION, rgDatingFor } from '@/lib/explore/rgDating'
import { matchKey } from '@/lib/play/artistMatch'
import { playableSet } from '@/lib/play/channelSongs'
import { discogsVideosFor } from '@/lib/play/discogsVideos'
import { quickLeadsFor } from '@/lib/play/quickLeads'
import { readCached } from '@/lib/play/queue/cacheEntry'
import { datedLeads, quickStart, type QuickArtist } from '@/lib/play/queue/quickStart'
import { readySongsFor } from '@/lib/play/readySongs'
import { queueCacheKey } from '@/lib/play/resolve'
import { userAgent } from '@/lib/userAgent'

/**
 * POST { decade, artists: [{ id, name }] } → what this place can play
 * right now (lib/play/queue/quickStart.ts has the rules). At most 4
 * YouTube units and 3 MusicBrainz calls, usually none; never a search.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MAX_ARTISTS = 320
const MAX_BODY = 100_000
/** The answer must leave time for the player itself to load. */
const BUDGET_MS = 3500

function artistsOf(value: unknown): QuickArtist[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_ARTISTS) return null
  const artists = new Map<string, QuickArtist>()
  for (const entry of value as { id?: unknown; name?: unknown }[]) {
    if (typeof entry?.id !== 'string' || !UUID.test(entry.id)) return null
    if (typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 200) return null
    artists.set(entry.id, { id: entry.id, name: entry.name.trim() })
  }
  return [...artists.values()]
}

/** Each title's earliest first-release year among the artist's recordings. */
async function recordingYears(mbid: string, titles: string[]): Promise<Map<string, number>> {
  const quoted = titles.map((title) => `"${title.replace(/[\\"]/g, '\\$&')}"`).join(' OR ')
  const query = encodeURIComponent(`arid:${mbid} AND recording:(${quoted})`)
  const res = await fetch(`https://musicbrainz.org/ws/2/recording?query=${query}&limit=100&fmt=json`, {
    headers: { 'User-Agent': userAgent('EarClefExplore/0.1') },
    signal: AbortSignal.timeout(BUDGET_MS),
  })
  if (!res.ok) throw new Error(`MusicBrainz HTTP ${res.status}`)
  const body = (await res.json()) as { recordings?: { title?: string; 'first-release-date'?: string }[] }
  const years = new Map<string, number>()
  for (const recording of body.recordings ?? []) {
    const key = matchKey(recording.title ?? '')
    const year = Number(recording['first-release-date']?.slice(0, 4))
    if (!key || !year) continue
    years.set(key, Math.min(year, years.get(key) ?? year))
  }
  return years
}

export async function POST(request: Request) {
  const text = await request.text()
  if (text.length > MAX_BODY) return NextResponse.json({ error: 'Too large' }, { status: 413 })
  let body: { decade?: unknown; artists?: unknown }
  try {
    body = (JSON.parse(text) ?? {}) as typeof body
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }
  const decade = body.decade
  const artists = artistsOf(body.artists)
  if (!artists || typeof decade !== 'number' || !/^(19|20)\d0$/.test(String(decade))) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }
  const names = new Map(artists.map(({ id, name }) => [id, name]))
  const apiKey = process.env.YOUTUBE_API_KEY
  try {
    const answer = await quickStart(
      artists,
      decade,
      {
        cached: async ({ id, name }) =>
          readCached({
            key: queueCacheKey(id, String(decade), name),
            mbid: id,
            name,
            allowSearch: false,
            redatedVersion: async () => ((await rgDatingFor(id)) ? RG_DATING_VERSION : null),
            // No key = serve without the 30-day re-read: a visitor waiting
            // for sound is no time for it, and the nightly sweep and the
            // ordinary read both do it.
            apiKey: undefined,
          }),
        readySongs: readySongsFor,
        leads: (id) => quickLeadsFor(id, decade),
        otherLeads: async (id) =>
          datedLeads(await discogsVideosFor(id), decade, await rgDatingFor(id), names.get(id) ?? ''),
        videoFacts: apiKey ? (ids) => playableSet(ids, apiKey) : null,
        recordingYears,
      },
      BUDGET_MS,
    )
    return NextResponse.json(answer, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('queue quick start failed:', error)
    return NextResponse.json({ error: 'Quick start failed' }, { status: 502 })
  }
}
