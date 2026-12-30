import type { Lead } from './queue/quickStart'

/**
 * Discogs leads that may be from one decade, by artist — the few the quick
 * start needs, in one file per decade. The full leads and date corrections
 * sit in 512 shards by artist id; reading a whole place's worth of those
 * took seconds on a cold server, most of the five a visitor should wait
 * (owner, Dec 30 2026: 10 s on average, Romania 1965 about 30).
 * Built, corrections applied, by scripts/build-quick-start.mjs.
 */

/** [videoId, work, 1 = the date still needs MusicBrainz] */
type StoredLead = [string, string, 1?]

const cache = new Map<number, Promise<Record<string, StoredLead[]>>>()

function loadDecade(decade: number): Promise<Record<string, StoredLead[]>> {
  const held = cache.get(decade)
  if (held) return held
  const loading = import(`./quick-leads/${decade}.json`)
    .then((file) => (file.default ?? file) as Record<string, StoredLead[]>)
    .catch(() => ({}))
  cache.set(decade, loading)
  return loading
}

export async function quickLeadsFor(mbid: string, decade: number): Promise<Lead[]> {
  const leads = await loadDecade(decade)
  if (!Object.hasOwn(leads, mbid)) return []
  return leads[mbid].map(([videoId, work, check]) => ({ videoId, work, era: check ? 'check' : 'in-era' }))
}
