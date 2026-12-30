/**
 * The place queue's quick start (owner, Dec 30 2026: "something to start
 * playing within 5 seconds tops and then while the first song plays it can
 * search for more songs").
 *
 * The ordinary walk asks about one artist at a time, and each answer it
 * has never given before waits on MusicBrainz's one-call-a-second limit:
 * India 1957 checked 35 of 257 artists in five minutes and played nothing.
 * This asks about the WHOLE place at once, from what is already at hand,
 * cheapest first, and stops as soon as there is something to play:
 *
 *   1. songs verified earlier — the queue's own cache and On this day's
 *      verified songs. No quota, no MusicBrainz.
 *   2. Discogs leads dated to the decade, for up to 50 videos across many
 *      artists in ONE videos.list call (1 unit).
 *   3. only when all that answers is a lead whose date needs MusicBrainz:
 *      one small recordings lookup per artist, a few at most.
 *
 * THE BAR DOES NOT MOVE. Every lead passes resolveArtist's own accept()
 * (uploader named for the artist, title names their work, playable, the
 * music gates) — stricter here, as no MusicBrainz aliases are read. The
 * year promise holds too: a song is 'in-era' only on a correction, a
 * Discogs-only title's earliest year, or MusicBrainz's earliest date.
 *
 * Nothing found here is stored: the ordinary walk still resolves these
 * artists in full, and its answers are what the next visitor's step 1
 * finds.
 */
import type { ArtistDating } from '../../explore/rgDating'
import { isNameOnly, matchKey } from '../artistMatch'
import type { VideoFacts } from '../channelSongs'
import type { DiscogsVideoRow } from '../discogsVideos'
import type { ReadySong } from '../readySongs'
import type { CacheVerdict } from './cacheEntry'
import { eraOfYear } from './eraTitles'
import { accept, type Candidate, type Identity } from './resolveArtist'
import type { TrackEraRating } from './types'

export interface QuickArtist {
  id: string
  name: string
}

export interface QuickTrack {
  videoId: string
  title: string
  /** Absent on cached entries from before era ratings: no claim either way. */
  era?: TrackEraRating
  eraTitle?: string
}

export interface QuickAnswer {
  /** Playable now, in the place's own order. */
  ready: { id: string; tracks: QuickTrack[] }[]
  /**
   * Artists whose cached answer is complete: nothing more to ask. (Those
   * with songs are in `ready` or keep their place in the walk.)
   */
  settled: string[]
  /** Artists the walk should ask about first: they have a lead for the decade. */
  likely: string[]
}

/** Everything that reaches outside, passed in so the rules can be tested. */
export interface QuickSources {
  cached: (artist: QuickArtist) => Promise<CacheVerdict>
  /** Years already corrected (scripts/build-quick-start.mjs). */
  readySongs: (id: string) => ReadySong[]
  /** Leads that may be from the decade, from one small prebuilt file. */
  leads: (id: string) => Promise<Lead[]>
  /** An artist's leads from other years: a file each, so asked last. */
  otherLeads: (id: string) => Promise<Lead[]>
  /** One videos.list call, at most 50 ids. Null = no YouTube key. */
  videoFacts: ((ids: string[]) => Promise<{ playable: Set<string>; meta: Map<string, VideoFacts> }>) | null
  /** Song title key → earliest year MusicBrainz gives, for these titles. */
  recordingYears: (mbid: string, titles: string[]) => Promise<Map<string, number>>
}

/** Artists with songs for the decade that make a good enough start. */
const ENOUGH_READY = 3
/** Artists handed back at once; the walk brings the rest. */
const MAX_READY = 10
const CACHE_READ_LIMIT = 120
const VIDEOS_PER_CALL = 50
const VIDEO_CALLS = 3
export const LEADS_PER_ARTIST = 3
/** Artists read for other years' songs when this year has none. */
const OTHER_YEARS_ARTISTS = 40
/** Longest the start waits on saved answers; less with songs in hand. */
const CACHE_WAIT_MS = 900
const CACHE_WAIT_READY_MS = 350
const DATE_LOOKUPS = 3
/** MusicBrainz asks for no more than one call a second. */
const MB_GAP_MS = 1100

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** The promise's answer, or `fallback` if it fails or outlives `ms`. */
export function within<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), Math.max(0, ms))
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve(fallback)
      },
    )
  })
}

export interface Lead {
  videoId: string
  work: string
  /**
   * 'in-era' — dated to the decade by a rule the resolver trusts;
   * 'check'  — a MusicBrainz title whose lead year says this decade, which
   *            alone is not proof (a reissue's year can stand in);
   * otherwise a different era.
   */
  era: TrackEraRating | 'check'
}

/** The era each lead can claim without asking MusicBrainz anything. */
export function datedLeads(rows: DiscogsVideoRow[], decade: number, dating: ArtistDating | null, artistName: string): Lead[] {
  return rows.flatMap(([videoId, work, year, source]): Lead[] => {
    if (isNameOnly(work, artistName)) return []
    const corrected = dating?.s[matchKey(work)]
    if (corrected !== undefined) {
      const era = eraOfYear(corrected, decade)
      // Move, don't copy (eraTitles.ts): corrected out of reach is dropped.
      return era === 'catalog' ? [] : [{ videoId, work, era }]
    }
    const era = eraOfYear(year, decade)
    if (source === 'd') return [{ videoId, work, era }]
    // No date claim beyond "not checked": the walk rates it properly.
    return [{ videoId, work, era: era === 'in-era' ? 'check' : 'catalog' }]
  })
}

/** One lead per artist, then a second each, …: many artists, not one deep. */
export function dealLeads(
  artists: { artist: QuickArtist; leads: Lead[] }[],
  wanted: (lead: Lead) => boolean,
  limit: number,
): { artist: QuickArtist; lead: Lead }[] {
  const dealt: { artist: QuickArtist; lead: Lead }[] = []
  const lists = artists.map(({ artist, leads }) => ({ artist, leads: leads.filter(wanted).slice(0, LEADS_PER_ARTIST) }))
  for (let round = 0; round < LEADS_PER_ARTIST; round++) {
    for (const { artist, leads } of lists) {
      if (dealt.length >= limit) return dealt
      if (leads[round]) dealt.push({ artist, lead: leads[round] })
    }
  }
  return dealt
}

/** May play under the year (QueuePlayer's verifiedForYear; Oct 13 2026 ruling). */
const isInEra = (track: QuickTrack) => track.era === 'in-era' || track.era === undefined

export async function quickStart(
  artists: QuickArtist[],
  decade: number,
  sources: QuickSources,
  budgetMs: number,
): Promise<QuickAnswer> {
  const deadline = Date.now() + budgetMs
  const left = () => deadline - Date.now()
  const rank = new Map(artists.map((artist, index) => [artist.id, index]))
  const found = new Map<string, QuickTrack[]>()
  const settled = new Set<string>()
  /** Cached as "only a search could answer": free sources are spent. */
  const spent = new Set<string>()
  const add = (id: string, track: QuickTrack) => {
    const held = found.get(id) ?? []
    if (!held.some((other) => other.videoId === track.videoId)) found.set(id, [...held, track])
  }
  const readyCount = () => [...found.values()].filter((tracks) => tracks.some(isInEra)).length

  // 1. Verified earlier.
  const ready = new Map(
    artists.map((artist) => [
      artist.id,
      sources.readySongs(artist.id).filter(([, , year]) => eraOfYear(year, decade) === 'in-era'),
    ]),
  )
  const inHand = [...ready.values()].filter((songs) => songs.length > 0).length
  const cacheWait = inHand >= ENOUGH_READY ? CACHE_WAIT_READY_MS : CACHE_WAIT_MS
  await Promise.all(
    artists.slice(0, CACHE_READ_LIMIT).map(async (artist) => {
      const verdict = await within<CacheVerdict>(sources.cached(artist), Math.min(cacheWait, left()), { kind: 'miss' })
      if (verdict.kind === 'deferred') spent.add(artist.id)
      if (verdict.kind !== 'serve') return
      settled.add(artist.id)
      for (const { videoId, title, era, eraTitle } of verdict.tracks) {
        add(artist.id, { videoId, title, era, eraTitle })
      }
    }),
  )
  for (const artist of artists) {
    if (settled.has(artist.id)) continue
    for (const [videoId, song] of ready.get(artist.id) ?? []) {
      add(artist.id, { videoId, title: song, era: 'in-era', eraTitle: song })
    }
  }

  // 2. Discogs leads, many artists to a call.
  const open = artists.filter((artist) => !settled.has(artist.id) && !spent.has(artist.id))
  const read = async (from: QuickArtist[], leadsOf: (id: string) => Promise<Lead[]>) =>
    (await Promise.all(from.map(async (artist) => ({ artist, leads: await leadsOf(artist.id) })))).filter(
      ({ leads }) => leads.length > 0,
    )
  const withLeads = await read(open, sources.leads)
  const mayBeInEra = (lead: Lead) => lead.era === 'in-era' || lead.era === 'check'
  const likely = withLeads.filter(({ leads }) => leads.some(mayBeInEra)).map(({ artist }) => artist.id)

  /** Passed every check except its date. */
  const undated = new Map<string, { artist: QuickArtist; tracks: QuickTrack[] }>()
  type Dealt = ReturnType<typeof dealLeads>
  /** One videos.list call: each artist's leads held to accept()'s bar. */
  const check = async (batch: Dealt) => {
    if (!sources.videoFacts || batch.length === 0) return
    const facts = await within(sources.videoFacts(batch.map(({ lead }) => lead.videoId)), left(), null)
    if (!facts) return
    for (const artist of new Set(batch.map((entry) => entry.artist))) {
      const identity: Identity = { name: artist.name, aliases: [], releaseKeys: new Set() }
      const leads = batch.filter((entry) => entry.artist === artist).map((entry) => entry.lead)
      const candidates = leads.map(
        (lead): Candidate => ({
          videoId: lead.videoId,
          title: lead.work,
          source: 'discogs',
          era: lead.era === 'check' ? 'catalog' : lead.era,
          eraTitle: lead.work,
          workKind: 'discogs',
          trusted: false,
        }),
      )
      const toCheck = new Set(leads.filter((lead) => lead.era === 'check').map((lead) => lead.videoId))
      for (const { videoId, title, era, eraTitle } of accept(candidates, identity, facts).tracks) {
        const track = { videoId, title, era, eraTitle }
        if (!toCheck.has(videoId)) add(artist.id, track)
        else undated.set(artist.id, { artist, tracks: [...(undated.get(artist.id)?.tracks ?? []), track] })
      }
    }
  }
  if (readyCount() < ENOUGH_READY) {
    const silent = withLeads.filter(({ artist }) => !found.has(artist.id))
    const dealt = dealLeads(silent, mayBeInEra, VIDEOS_PER_CALL * VIDEO_CALLS)
    // Side by side: a second call after an empty first cost its whole wait.
    const batches: Dealt[] = []
    for (let at = 0; at < dealt.length; at += VIDEOS_PER_CALL) batches.push(dealt.slice(at, at + VIDEOS_PER_CALL))
    await Promise.all(batches.map(check))
  }

  // 3. A date from MusicBrainz, only while there is still nothing to play.
  let lookups = 0
  for (const { artist, tracks } of undated.values()) {
    if (readyCount() > 0 || lookups >= DATE_LOOKUPS) break
    if (lookups > 0) await wait(MB_GAP_MS)
    if (left() < 300) break
    lookups += 1
    const years = await within(
      sources.recordingYears(artist.id, tracks.map((track) => track.eraTitle ?? '')),
      left(),
      new Map<string, number>(),
    )
    for (const track of tracks) {
      const era = eraOfYear(years.get(matchKey(track.eraTitle ?? '')), decade)
      if (era === 'in-era') add(artist.id, { ...track, era })
    }
  }

  // 4. Nothing for this year: other years' songs, to offer by name.
  if (found.size === 0 && sources.videoFacts && left() > 700) {
    const others = await within(read(open.slice(0, OTHER_YEARS_ARTISTS), sources.otherLeads), left() - 400, [])
    await check(dealLeads(others, (lead) => !mayBeInEra(lead), VIDEOS_PER_CALL))
  }

  const ordered = [...found]
    .sort(([a], [b]) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0))
    .map(([id, tracks]) => ({ id, tracks }))
  const inEra = ordered.filter(({ tracks }) => tracks.some(isInEra))
  const handing = (inEra.length > 0 ? inEra : ordered).slice(0, MAX_READY)
  const handed = new Set(handing.map(({ id }) => id))
  return {
    ready: handing,
    settled: [...settled].filter((id) => handed.has(id) || !found.has(id)),
    likely,
  }
}
