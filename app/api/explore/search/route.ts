import { NextResponse } from 'next/server'
import { subdivisionByName } from '@/lib/explore/subdivisions'
import { regionByCode, regionByName } from '@/lib/explore/states'
import type { SearchChoice, SearchResult } from '@/lib/explore/panelData'
import { claimedPlaceByQuery } from '@/lib/explore/claimedPlaces'
import {
  rosterExact,
  rosterPartial,
  type RosterMatch,
  type RosterRow,
} from '@/lib/explore/rosterMatch'
import roster from '@/lib/discover/roster.json'
import { userAgent } from '@/lib/userAgent'

const USER_AGENT = userAgent('EarClefExplore/0.1')
const MAX_PARENT_HOPS = 4
/**
 * MusicBrainz normalizes scores so the TOP hit is always 100 — the old
 * ≥85 bar let "Trust in the Sun" open "Suntrust" with full confidence.
 * Now the top hit opens on its own ONLY when its name IS the query;
 * everything else at or above this score is offered as a choice.
 */
const ARTIST_CHOICE_MIN_SCORE = 60
const ARTIST_CHOICES = 3
const ROSTER_ROWS = roster as RosterRow[]

/**
 * ORDER OF TRUTH (owner ruling, Oct 12 2026): the Ear Clef roster is
 * checked first; a certain match opens on its own; an uncertain one is
 * returned as `choices` for the visitor to pick from — never a silent
 * guess. Certain = the normalized name IS the query (a roster artist,
 * a claimed place or subdivision, a MusicBrainz area, or the top
 * MusicBrainz artist). Roster partials ride along as choices whenever
 * anything else matched, so the band's own page is always one tap away.
 */

/**
 * Hits only. A miss is never memoized: an artist who adds themselves to
 * MusicBrainz after a friend searched for them must not stay "not
 * found" for the life of the function (see /get-on-the-map).
 */
const memo = new Map<string, SearchResult>()

interface MbArea {
  id: string
  name: string
  score?: number
  'iso-3166-1-codes'?: string[]
  'iso-3166-2-codes'?: string[]
  relations?: {
    type: string
    direction?: string
    area?: MbArea
  }[]
}

/** MusicBrainz normalizes top-hit scores, so "Aphex Twin" surfaces the
 * area "Twin" at full confidence. A place search is always the place's
 * own name — require normalized equality; everything else falls
 * through to the artist lookup. */
function normalizedName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function mbFetch(url: string): Promise<Response> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
    if ((res.status === 503 || res.status === 429) && attempt === 1) {
      await sleep(1200)
      continue
    }
    return res
  }
  throw new Error('unreachable')
}

function countryCodeOf(area: MbArea): string | undefined {
  return area['iso-3166-1-codes']?.[0]
}

/** A known region code (US state / UK nation) carried by this area. */
function regionCodeOf(area: MbArea): string | undefined {
  return (area['iso-3166-2-codes'] ?? []).find((code) => regionByCode(code))
}

/**
 * Walk "part of" relations upward until an area carries a country code
 * — or a region code, which wins: "Las Vegas" should open Nevada and
 * "Manchester" should open England, not the whole country.
 */
async function resolveCountry(area: MbArea): Promise<string | undefined> {
  let current = area
  for (let hop = 0; hop < MAX_PARENT_HOPS; hop++) {
    const region = regionCodeOf(current)
    if (region) return region
    const direct = countryCodeOf(current)
    if (direct) return direct

    await sleep(1050)
    const res = await mbFetch(
      `https://musicbrainz.org/ws/2/area/${current.id}?inc=area-rels&fmt=json`,
    )
    if (!res.ok) return undefined
    const body = (await res.json()) as MbArea
    const bodyRegion = regionCodeOf(body)
    if (bodyRegion) return bodyRegion

    const partOf = (body.relations ?? []).filter(
      (rel) => rel.type === 'part of' && rel.area,
    )
    const withState = partOf.find((rel) => regionCodeOf(rel.area!))
    const withCode = partOf.find((rel) => countryCodeOf(rel.area!))
    const parent =
      withState?.area ??
      withCode?.area ??
      partOf.find((rel) => rel.direction === 'backward')?.area ??
      partOf[0]?.area
    if (!parent) return undefined
    current = parent
  }
  return undefined
}

interface MbArtistHit {
  id: string
  name: string
  score?: number
  disambiguation?: string
  type?: string
  country?: string
  'life-span'?: { begin?: string }
}

/** MusicBrainz names its special-purpose artists in square brackets. */
function isSpecialPurpose(name: string): boolean {
  return /^\[.*\]$/.test(name.trim())
}

/** "Suntrust, 1969" was a disambiguation shown as a name. Keep the name
 * clean and put what tells two artists apart on its own line. */
function artistDetail(hit: MbArtistHit): string | undefined {
  const parts = [
    hit.disambiguation,
    hit.type,
    hit.country,
    hit['life-span']?.begin?.slice(0, 4),
  ].filter((part): part is string => Boolean(part))
  return parts.length > 0 ? `MusicBrainz · ${parts.join(' · ')}` : 'MusicBrainz'
}

/**
 * MusicBrainz artists for the query: `certain` when the top hit's name
 * IS the query, otherwise up to three plausible hits as choices.
 * Throws on MB failure so a transient outage never memoizes as a
 * permanent miss.
 */
async function findArtists(
  query: string,
): Promise<{ certain: SearchChoice | null; choices: SearchChoice[] }> {
  const res = await mbFetch(
    `https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent(query)}&limit=${ARTIST_CHOICES}&fmt=json`,
  )
  if (!res.ok) throw new Error(`artist search HTTP ${res.status}`)
  const body = (await res.json()) as { artists?: MbArtistHit[] }
  // MusicBrainz's special-purpose artists ("[no artist]", "[unknown]",
  // "[traditional]") win the normalized top score for gibberish, which
  // sent a musician searching their own absent name to a bogus panel
  // instead of the not-found line that points at /get-on-the-map.
  const hits = (body.artists ?? []).filter(
    (hit) => !isSpecialPurpose(hit.name) && (hit.score ?? 0) >= ARTIST_CHOICE_MIN_SCORE,
  )
  const choices: SearchChoice[] = hits.map((hit) => ({
    kind: 'artist',
    artist: { mbid: hit.id, name: hit.name },
    detail: artistDetail(hit),
  }))
  const top = hits[0]
  const certain =
    top && normalizedName(top.name) === normalizedName(query)
      ? choices[0]
      : null
  return { certain, choices }
}

function rosterChoice(match: RosterMatch): SearchChoice {
  return {
    kind: 'roster',
    artist: { slug: match.slug, name: match.name },
    detail: match.identity ? `On Ear Clef · ${match.identity}` : 'On Ear Clef',
  }
}

/** Nothing else is in doubt → open it; roster partials in play → ask. */
function certainOr(
  result: SearchChoice,
  rosterPartials: RosterMatch[],
): SearchResult {
  if (rosterPartials.length === 0) return result
  return {
    kind: 'choices',
    choices: [...rosterPartials.map(rosterChoice), result],
  }
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('q')?.trim() ?? ''
  if (query.length < 2 || query.length > 80) {
    return NextResponse.json({ error: 'Invalid query' }, { status: 400 })
  }

  const key = query.toLowerCase()
  const cached = memo.get(key)
  if (cached) return respond(cached)

  // Our own roster first. An exact name opens the artist's page here.
  const onRoster = rosterExact(ROSTER_ROWS, query)
  if (onRoster) {
    const result: SearchResult = rosterChoice(onRoster)
    memo.set(key, result)
    return respond(result)
  }
  // Looser roster matches are never opened alone — they ride along as
  // choices beside whatever else matches, and stand alone only when
  // nothing else does.
  const rosterPartials = rosterPartial(ROSTER_ROWS, query)

  // Claimed places win next — "Tibet" (or an alias, Xizang included)
  // opens the claimed-place panel, never a walk up to a parent state.
  const claimed = claimedPlaceByQuery(query)
  if (claimed) {
    const result = certainOr(
      { kind: 'place', country: claimed.id, area: claimed.name },
      rosterPartials,
    )
    memo.set(key, result)
    return respond(result)
  }

  // Configured subdivisions and regions win by name — "Hawaii" opens
  // US-HI, "Scotland" opens GB-SCT, never the whole country.
  const subdivision = subdivisionByName(query) ?? regionByName(query)
  if (subdivision) {
    const result = certainOr(
      { kind: 'place', country: subdivision.code, area: subdivision.name },
      rosterPartials,
    )
    memo.set(key, result)
    return respond(result)
  }

  try {
    const res = await mbFetch(
      `https://musicbrainz.org/ws/2/area?query=${encodeURIComponent(query)}&limit=5&fmt=json`,
    )
    if (res.status === 503 || res.status === 429) {
      return NextResponse.json({ error: 'Rate limited' }, { status: 429 })
    }
    if (!res.ok) throw new Error(`MusicBrainz HTTP ${res.status}`)

    const body = (await res.json()) as { areas?: MbArea[] }
    const top = body.areas?.find(
      (area) => normalizedName(area.name) === normalizedName(query),
    )
    const country = top ? await resolveCountry(top) : undefined

    if (top && country) {
      const result = certainOr(
        { kind: 'place', country, area: top.name },
        rosterPartials,
      )
      memo.set(key, result)
      return respond(result)
    }

    // No place matched — maybe it's an artist ("what did they put out
    // in this era?" is answered by the artist-era panel client-side).
    await sleep(1050)
    const artists = await findArtists(query)
    if (artists.certain) {
      const result = certainOr(artists.certain, rosterPartials)
      memo.set(key, result)
      return respond(result)
    }
    const choices: SearchChoice[] = [
      ...rosterPartials.map(rosterChoice),
      ...artists.choices,
    ]
    if (choices.length > 0) {
      const result: SearchResult = { kind: 'choices', choices }
      memo.set(key, result)
      return respond(result)
    }
    return withMissHeaders(
      NextResponse.json({ error: 'No match' }, { status: 404 }),
    )
  } catch (error) {
    console.error(`explore search "${query}" failed:`, error)
    return NextResponse.json({ error: 'Search unavailable' }, { status: 502 })
  }
}

/** A miss expires in an hour: the 30-day hit TTL would hide a newly
 * added artist from the very person who just added themselves. */
const MISS_CACHE_CONTROL = 'public, s-maxage=3600, stale-while-revalidate=600'

/**
 * A roster hit or a list of choices is cached a DAY, not a month: the
 * roster grows, and a list of choices is where a newly added artist
 * must appear next time, not in thirty days.
 */
const SHORT_CACHE_CONTROL = 'public, s-maxage=86400, stale-while-revalidate=3600'

function respond(result: SearchResult): NextResponse {
  const response = NextResponse.json(result)
  if (result.kind === 'roster' || result.kind === 'choices') {
    response.headers.set('Cache-Control', SHORT_CACHE_CONTROL)
    response.headers.set('Netlify-Vary', 'query=q')
    return response
  }
  return withCacheHeaders(response)
}

function withMissHeaders(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', MISS_CACHE_CONTROL)
  response.headers.set('Netlify-Vary', 'query=q')
  return response
}

function withCacheHeaders(response: NextResponse): NextResponse {
  response.headers.set(
    'Cache-Control',
    'public, s-maxage=2592000, stale-while-revalidate=604800',
  )
  // Netlify's CDN ignores query strings in function cache keys unless
  // told otherwise — without this, the first cached search is served
  // for EVERY query (the "everything resolves to Iceland" bug).
  response.headers.set('Netlify-Vary', 'query=q')
  return response
}
