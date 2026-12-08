/**
 * A playable song for a Discover pick (owner, Oct 10–11 2026: "a
 * playable YouTube song, preferably an official music video, instead
 * of Bandcamp links").
 *
 * SOURCES, both verified before anything is ranked:
 *   1. Discogs release videos under the On-this-day identity bar
 *      (../play/songIdentity): the artist's Discogs id from MusicBrainz's
 *      own url relation is credited on the record, and the video title
 *      equals a track's. Measured Oct 11 on 21 real picks: 21 songs, 14
 *      official videos, 5 quota units.
 *   2. The artist's MB-linked YouTube channel, matched to their release-
 *      group titles as whole units (no containment since Nov 24, 2026).
 *      Adds the odd official video Discogs users have not attached yet.
 *   Discogs videos are named by title only — never by length (Nov 24).
 *   A livestream's recording is never a pick (isBroadcast).
 *   The verified-search path is NOT used here: 100 units a pick for
 *   audio at best, measured.
 *
 * PICK (../play/officialVideo): one batched playability check, the
 * queue's content gates, whole-record uploads out; then official video
 * → audio → plain video, non-official uploads only from a trusted
 * uploader (the artist, their VEVO/official/Topic channel, a credited
 * label); the pick's knownFor title leads its tier. Nothing found →
 * null, and the card keeps its current link.
 *
 * Relative imports only: bundled into the Netlify background function.
 */
import {
  channelId,
  channelUploads,
  decodeEntities,
  playableSet,
  youtubeRel,
  type Upload,
} from '../play/channelSongs'
import {
  annotationOf,
  isNonSongUpload,
  nonMusicVerdict,
} from '../play/contentGates'
import { discogsArtistGroups, discogsArtistRecords, discogsReleaseLabels } from '../play/discogsApi'
import { isTrustedUploader, isWholeRecordUpload, uploadKindOf, type UploadKind } from '../play/officialVideo'
import { recordSongCandidates } from '../play/songIdentity'
import { normalizeName, titleVariants, variantsIntersect, wholeTitleKeys } from '../play/titleVariants'
import { labelledSongTitle, namesVersion } from '../play/versionNote'
import { mbBandNames, ownEnsembleKeys, type MbArtistRelation } from './ownEnsembles'

export interface DiscoverSong {
  videoId: string
  /** The song as the catalog names it. */
  title: string
  /** The upload's own title on YouTube. */
  uploadTitle: string
  kind: UploadKind
  source: 'discogs' | 'channel'
  uploader: string
  /** The record the song was verified on (Discogs source). */
  release?: string
}

interface MbUrlRelation {
  type?: string
  url?: { resource?: string }
}

export interface SongContext {
  name: string
  knownFor: string
  /** The artist's MusicBrainz url and artist relations (already fetched for play). */
  relations: readonly (MbUrlRelation & MbArtistRelation)[]
  /** Canonical name plus typed MB aliases. */
  aliases: readonly string[]
  /**
   * The names an OWN group may be named after (./ownEnsembles): the
   * canonical name and "Artist name"/"Legal name" aliases only.
   */
  ownNames?: readonly string[]
  /** Release-group titles for the channel path. */
  titles: readonly string[]
  /**
   * Album and EP titles among them: on the channel path such a title may
   * be a track's album, or the whole record, rather than a song.
   */
  records?: readonly string[]
  /** Studio album titles, newest first: read on Discogs right after the knownFor. */
  albums?: readonly string[]
  /** Epoch ms: no new network work after this. */
  deadline: number
  /** Discogs records read at most (the local stocking run reads deeper). */
  maxRecords?: number
  /** Step-by-step notes on how the song was (or wasn't) found — `discover-stock why`. */
  trace?: (line: string) => void
  /** Called when a Discogs or YouTube call did not answer, so a miss is not a verdict. */
  onUnavailable?: (where: string) => void
  /**
   * Called with each uploader a returned song plays from ONLY because it
   * is the artist's own group's Topic channel — the run log lists them
   * for the hand-check (owner, Dec 8 2026).
   */
  onGroupChannel?: (channel: string) => void
}

/** Before playability: what was found and where. */
interface Found {
  videoId: string
  uploadTitle: string
  songTitle: string
  release: string
  source: DiscoverSong['source']
  /** Matched on an album's or EP's own title (the channel path). */
  record?: boolean
}

/** After playability: what the ranking reads. */
export interface RankedInput extends Found {
  uploader: string
  playable: boolean
  nonMusic: boolean
  /** A livestream's recording: never a pick, whatever its title. */
  broadcast?: boolean
  /** The video's length, when YouTube said. */
  seconds?: number
}

interface RankContext {
  name: string
  aliases: ReadonlySet<string>
  knownFor: string
  labels: readonly string[]
  /** Keys of the artist's own groups: their Topic channels count as the artist's (./ownEnsembles). */
  ensembles?: ReadonlySet<string>
}

/** Title-verified Discogs songs that are plenty to rank: the first read stops here (a miss reads on). */
const ENOUGH_SONGS = 8
/** Candidates the batched playability call can take: 50 ids = 1 unit. */
const MAX_CHECKED = 50
/** Titles walked on the artist's own channel. */
const MAX_CHANNEL_TITLES = 40
/** Album pressings read for label names on a miss. */
const MAX_PRESSINGS = 5
const TIER: Record<UploadKind, number> = { 'official-video': 0, audio: 1, video: 2 }
/** A pick is named by its title, never by its length (./songIdentity IdentityOptions). */
const BY_TITLE_ONLY = { byLength: false } as const
/**
 * Longer than this AND sent out live: a broadcast, not a song. A
 * Premiere also carries live-stream details, so length tells them apart
 * — a premiered music video runs minutes, a livestream far longer.
 */
const BROADCAST_SECONDS = 12 * 60

/**
 * Longer than this AND matched on an album's or EP's own title: the
 * whole record in one video, not a song (Nov 28 2026: Yves Tumor's
 * "The Asymptotical World EP (Official Audio)").
 */
const WHOLE_RECORD_SECONDS = 12 * 60

/** A live broadcast's recording (a livestream), not a song. */
export function isBroadcast(facts: { streamed?: boolean; seconds?: number } | undefined): boolean {
  return Boolean(facts?.streamed) && (facts?.seconds ?? 0) > BROADCAST_SECONDS
}

export function discogsIdsOf(relations: readonly MbUrlRelation[]): number[] {
  return relations.flatMap((relation) => {
    const match = relation.url?.resource?.match(/^https?:\/\/(?:www\.)?discogs\.com\/artist\/(\d+)/)
    return match ? [Number(match[1])] : []
  })
}

/**
 * The channel walk, era-free: for each catalog title the upload whose
 * annotation adds least (official video preferred by the ranking later,
 * not here). The channel is the artist's own MB-linked one, so it never
 * decides WHO — but it does decide which song the pick is shown as, so
 * the upload must name the title as a whole unit (./titleVariants), the
 * same bar as the Discogs path — and the catalogue title only as a whole
 * title (wholeTitleKeys: never a fragment of it, never what is left once
 * the artist's own name is cut out). Until Nov 24, 2026 any upload merely
 * CONTAINING the title passed: Mediæval Bæbes' livestream "MediaevalBaebes
 * is live" became their album "Live" (owner: "A pick should only play a
 * real song, shown under its real title").
 */
/**
 * A title carrying the artist's own name ("Wu Fei & Abigail Washburn"):
 * uploads lead with the artist's credit, so on the channel path such a
 * title meets uploads of any song (Nov 24, 2026: "Wu Fei & Abigail
 * Washburn :: Water is Wide / Wusuli Boat Song" became the album). Their
 * songs still come through the Discogs path, track by track.
 */
function namesTheArtist(keys: ReadonlySet<string>, aliases: ReadonlySet<string>): boolean {
  return [...aliases].some((alias) => alias.length >= 3 && [...keys].some((key) => key.includes(alias)))
}

/** Where an upload title divides into parts: dashes, bars, slashes, quotes and brackets. */
const TITLE_PARTS = /\s+[-–—|·:~/]+\s*|\s*[-–—|·~/]+\s+|\s-(?=\S)|(?<=\S)-\s|["“”«»„「」『』()[\]{}（）［］【】]|\s{2,}/
/** Words that say what kind of upload it is, never which song. */
const UPLOAD_WORDS =
  /^(?:(?:official|officiel|oficial|music|video|vídeo|videoclip|clip|audio|lyrics?|visuali[sz]er|hq|hd|4k|mv|m\/v|full|remaster(?:ed)?|\d{2,4})\s*)+$/iu
const CREDIT = /^(?:feat\.?|ft\.?|featuring|with|w\/|&|\+|x|vs\.?|prod\.?|produced by)(?![\p{L}\p{N}])/iu

/**
 * Does the upload name a song besides the matched title? On the channel
 * path an album's title is often the album a track comes from: "Blue
 * Sky Black Death - Starry -NOIR- OFFICIAL HQ" is "Starry", and "The
 * Twilight Sad - It Never Was The Same | Òran Mór Session" is "It Never
 * Was The Same" (Nov 28 2026). The artist's name, upload words ("Official
 * Audio"), credits and version notes ("Live at …") are not songs.
 */
export function namesAnotherSong(uploadTitle: string, title: string, aliases: ReadonlySet<string>): boolean {
  const wanted = titleVariants(title, aliases)
  return decodeEntities(uploadTitle)
    .split(TITLE_PARTS)
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .some((part) => {
      const variants = titleVariants(part, aliases)
      if (variants.size === 0 || variantsIntersect(variants, wanted)) return false
      return !UPLOAD_WORDS.test(part) && !CREDIT.test(part) && !namesVersion(part)
    })
}

export function channelCandidates(
  uploads: readonly Upload[],
  titles: readonly string[],
  name: string,
  aliases: ReadonlySet<string> = new Set(),
  /** Album and EP titles (SongContext.records). */
  records: ReadonlySet<string> = new Set(),
): Found[] {
  const taken = new Set<string>()
  const recordKeys = new Set([...records].map(normalizeName))
  const named = uploads.map((upload) => ({ upload, variants: titleVariants(upload.title, aliases) }))
  return titles.slice(0, MAX_CHANNEL_TITLES).flatMap((title) => {
    // A self-titled record leaves no variant once the artist's name is
    // set aside, so it is never matched here — it names the artist, not a song.
    const wanted = wholeTitleKeys(title, aliases)
    if (wanted.size === 0 || namesTheArtist(wanted, aliases)) return []
    const record = recordKeys.has(normalizeName(title))
    const best = named
      .filter(({ upload, variants }) => !taken.has(upload.videoId) && variantsIntersect(variants, wanted))
      .map(({ upload }) => upload)
      .filter((upload) => !isNonSongUpload(upload.title, title, name))
      // A record's title beside another song's: that song, from the record — not this title.
      .filter((upload) => !record || !namesAnotherSong(upload.title, title, aliases))
      .map((upload) => ({ upload, noise: annotationOf(upload.title, title, name).length }))
      .sort((a, b) => a.noise - b.noise)[0]
    if (!best) return []
    taken.add(best.upload.videoId)
    return [
      {
        videoId: best.upload.videoId,
        uploadTitle: decodeEntities(best.upload.title),
        songTitle: title,
        release: title,
        source: 'channel' as const,
        ...(record ? { record: true } : {}),
      },
    ]
  })
}

/**
 * A channel read that failed because YouTube was busy or unreachable is
 * not a verdict; a 404 (the MB-linked channel is gone) or a plain 403 is
 * YouTube's answer and is final (Godspeed You! Black Emperor, Oct 27 2026).
 */
export function channelFailureIsTransient(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return !/YouTube HTTP 404|^YouTube 403$/.test(message)
}

async function fromChannel(
  context: SongContext,
  apiKey: string,
  aliases: ReadonlySet<string>,
): Promise<Found[]> {
  const trace = context.trace
  const channelUrl = youtubeRel([...context.relations])
  if (!channelUrl) trace?.('channel: MusicBrainz lists no YouTube channel for the artist')
  if (!channelUrl || context.titles.length === 0 || Date.now() > context.deadline) return []
  try {
    const id = await channelId(channelUrl, apiKey)
    if (!id) {
      trace?.(`channel: ${channelUrl} did not resolve to a channel id`)
      return []
    }
    const uploads = await channelUploads(id, apiKey)
    const found = channelCandidates(uploads, context.titles, context.name, aliases, new Set(context.records ?? []))
    trace?.(
      `channel: ${uploads.length} uploads; ${found.length} name a release-group title as a whole (${context.titles.length} titles walked — album TRACKS are not matched on this path)`,
    )
    return found
  } catch (error) {
    trace?.(`channel: failed (${(error as Error).message})`)
    if (channelFailureIsTransient(error)) context.onUnavailable?.('youtube channel')
    return [] // quota or network: the Discogs path still stands
  }
}

interface DiscogsFound {
  found: Found[]
  labels: string[]
  /** Records fetched, for a read that goes on past them. */
  read: string[]
  stoppedEarly: boolean
  /** Record title → its master's main pressing, for label names. */
  pressings: ReadonlyMap<string, number>
}

/**
 * The artist's verified Discogs videos. The first read stops at
 * ENOUGH_SONGS title matches; a read given `skip` goes on through the
 * records left, with no early stop.
 */
async function fromDiscogs(
  context: SongContext,
  aliases: ReadonlySet<string>,
  skip?: ReadonlySet<string>,
): Promise<DiscogsFound> {
  const trace = context.trace
  const ids = discogsIdsOf(context.relations)
  if (ids.length === 0) {
    if (!skip) trace?.('discogs: MusicBrainz lists no Discogs artist for the artist')
    return { found: [], labels: [], read: [], stoppedEarly: false, pressings: new Map() }
  }
  const idSet = new Set(ids)
  const { records, labels, failed, read, stoppedEarly } = await discogsArtistRecords(ids, {
    deadline: context.deadline,
    preferTitles: [context.knownFor, ...(context.albums ?? [])],
    maxRecords: context.maxRecords,
    skip,
    enough: skip
      ? undefined
      : (soFar) => recordSongCandidates(soFar, idSet, aliases, BY_TITLE_ONLY).length >= ENOUGH_SONGS,
  })
  if (failed) {
    trace?.('discogs: some calls did not answer')
    context.onUnavailable?.('discogs')
  }
  const verified = recordSongCandidates(records, idSet, aliases, BY_TITLE_ONLY)
  if (trace) {
    trace(`discogs: artist ${ids.join(', ')}; ${records.length} ${skip ? 'more ' : ''}records with videos read`)
    for (const record of records) {
      const kept = verified.filter((candidate) => candidate.release === record.title).length
      trace(`  ${record.year ?? '????'} "${record.title}": ${record.videos.length} videos, ${kept} pass the identity bar`)
      for (const video of record.videos.slice(0, 12)) {
        const ok = verified.some((candidate) => candidate.videoId === video.videoId)
        trace(`    ${ok ? '✓' : '·'} ${video.title}`)
      }
    }
  }
  const found = verified.map((candidate) => ({
    videoId: candidate.videoId,
    uploadTitle: candidate.uploadTitle,
    songTitle: candidate.songTitle,
    release: candidate.release,
    source: 'discogs' as const,
  }))
  const pressings = new Map(
    records.flatMap((record) => (record.mainRelease ? [[record.title, record.mainRelease] as const] : [])),
  )
  return { found, labels, read, stoppedEarly, pressings }
}

/** Order candidates before the one playability call so the best 50 are checked. */
function preRank(found: readonly Found[], context: RankContext): Found[] {
  const knownFor = titleVariants(context.knownFor, context.aliases)
  const score = (entry: Found) =>
    TIER[uploadKindOf(entry.uploadTitle, entry.songTitle, context.name)] * 2 +
    (variantsIntersect(titleVariants(entry.songTitle, context.aliases), knownFor) ||
    variantsIntersect(titleVariants(entry.release, context.aliases), knownFor)
      ? 0
      : 1)
  return [...found].sort((a, b) => score(a) - score(b))
}

/** One video per id: the artist's own channel wins a tie with Discogs. */
function dedupe(found: readonly Found[]): Found[] {
  const byId = new Map<string, Found>()
  for (const entry of found) {
    const held = byId.get(entry.videoId)
    if (!held || (held.source === 'discogs' && entry.source === 'channel')) byId.set(entry.videoId, entry)
  }
  return [...byId.values()]
}

/**
 * The ranking over playability-checked candidates: every song that
 * passes, best first, ONE per song — another video or a live take of a
 * song already listed is not another song. The first is the pick's
 * song; the rest are "more from this artist" (owner, Nov 28 2026: "It
 * must be that artist's music only" — each one passed the same identity
 * bar as the first). Pure, so the rules are testable without the network.
 */
export function rankSongs(candidates: readonly RankedInput[], context: RankContext): DiscoverSong[] {
  const knownFor = titleVariants(context.knownFor, context.aliases)
  const ranked = candidates
    .filter((entry) => entry.playable && !entry.nonMusic && !entry.broadcast)
    // Matched on a record's own title and far longer than a song: the whole record.
    .filter((entry) => !(entry.record && (entry.seconds ?? 0) > WHOLE_RECORD_SECONDS))
    .filter((entry) => !isWholeRecordUpload(entry.uploadTitle, entry.songTitle, context.name))
    .map((entry) => {
      const trusted = entry.source === 'channel' || isTrustedUploader(entry.uploader, context.aliases, context.labels, context.ensembles)
      return { entry, trusted, kind: uploadKindOf(entry.uploadTitle, entry.songTitle, context.name, entry.uploader, trusted) }
    })
    // An untrusted uploader's song plays only as an official video that names the artist.
    .filter(
      ({ entry, kind, trusted }) =>
        trusted || (kind === 'official-video' && uploadNamesArtist(entry.uploadTitle, context.name, context.aliases)),
    )
    .map(({ entry, kind }, order) => ({
      entry,
      kind,
      tier: TIER[kind],
      known:
        variantsIntersect(titleVariants(entry.songTitle, context.aliases), knownFor) ||
        variantsIntersect(titleVariants(entry.release, context.aliases), knownFor)
          ? 0
          : 1,
      order,
    }))
    .sort((a, b) => a.tier - b.tier || a.known - b.known || a.order - b.order)
  const listed: Set<string>[] = []
  return ranked.flatMap(({ entry, kind }) => {
    // A title with no variants ("4:02" reads as a length) is still a song: kept, never merged.
    const variants = titleVariants(entry.songTitle, context.aliases)
    if (variants.size > 0 && listed.some((seen) => variantsIntersect(seen, variants))) return []
    if (variants.size > 0) listed.push(variants)
    return [
      {
        videoId: entry.videoId,
        title: labelledSongTitle(entry.songTitle, entry.uploadTitle, context.name, context.aliases),
        uploadTitle: entry.uploadTitle,
        kind,
        source: entry.source,
        uploader: entry.uploader,
        ...(entry.source === 'discogs' ? { release: entry.release } : {}),
      },
    ]
  })
}

const spacedWords = (value: string) =>
  ` ${value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `

/**
 * Does the upload's title name the artist? An "Official Video" from a
 * channel that is not the artist's or a credited label's must (review,
 * Nov 28 2026): a Discogs user can attach another act's official video
 * of a same-titled song to the artist's record, and "more from this
 * artist" plays up to ten songs a pick with no hand-check. Names of four
 * letters or more match inside the folded title; shorter ones ("Mew")
 * only as a whole word.
 */
export function uploadNamesArtist(uploadTitle: string, name: string, aliases: ReadonlySet<string>): boolean {
  const joined = normalizeName(uploadTitle)
  if ([...aliases, normalizeName(name)].some((key) => key.length >= 4 && joined.includes(key))) return true
  const words = spacedWords(name)
  return words.trim() !== '' && spacedWords(uploadTitle).includes(words)
}

/** The pick's song: the best of rankSongs. */
export function chooseSong(candidates: readonly RankedInput[], context: RankContext): DiscoverSong | null {
  return rankSongs(candidates, context)[0] ?? null
}

/** One batched playability call (1 unit for up to 50 ids) and the content gates. */
async function checkCandidates(
  checked: readonly Found[],
  apiKey: string,
  context: SongContext,
  rank: RankContext,
): Promise<RankedInput[]> {
  const { playable, meta } = await playableSet(
    checked.map((entry) => entry.videoId),
    apiKey,
  )
  const inputs: RankedInput[] = checked.map((entry) => {
    const facts = meta.get(entry.videoId)
    return {
      ...entry,
      uploader: facts?.channelTitle ?? '',
      playable: playable.has(entry.videoId),
      broadcast: isBroadcast(facts),
      seconds: facts?.seconds,
      nonMusic:
        nonMusicVerdict({
          title: entry.uploadTitle,
          workTitle: entry.songTitle,
          artistName: context.name,
          topicUrls: facts?.topicUrls,
          description: facts?.description,
        }).reasons.length > 0,
    }
  })
  if (context.trace) {
    for (const input of inputs) {
      const trusted = input.source === 'channel' || isTrustedUploader(input.uploader, rank.aliases, rank.labels, rank.ensembles)
      const kind = uploadKindOf(input.uploadTitle, input.songTitle, context.name, input.uploader, trusted)
      context.trace(
        `candidate ${input.videoId} "${input.uploadTitle}" by ${input.uploader || '?'} → ${kind}` +
          `${input.playable ? '' : ', NOT playable'}${input.nonMusic ? ', flagged non-music' : ''}` +
          `${input.broadcast ? ', a livestream recording' : ''}` +
          `${kind === 'official-video' || input.source === 'channel' || trusted ? '' : ', uploader not trusted'}`,
      )
    }
  }
  return inputs
}

/**
 * Discogs masters carry no label names, so a label's own uploads of a
 * master-based album read "not trusted" (Oct 27, 2026: Brownswood
 * Recordings' Black Focus uploads, Yussef Kamaal). On a miss the labels
 * of those albums' main pressings are read and the ranking runs again.
 */
async function trustedThroughPressings(
  inputs: readonly RankedInput[],
  pressings: ReadonlyMap<string, number>,
  context: SongContext,
  rank: RankContext,
): Promise<DiscoverSong[]> {
  const ids = [
    ...new Set(
      inputs
        .filter((input) => input.source === 'discogs' && input.playable && !input.nonMusic && !input.broadcast)
        .filter((input) => !isTrustedUploader(input.uploader, rank.aliases, rank.labels, rank.ensembles))
        .flatMap((input) => {
          const id = pressings.get(input.release)
          return id ? [id] : []
        }),
    ),
  ].slice(0, MAX_PRESSINGS)
  if (ids.length === 0) return []
  const { labels, failed } = await discogsReleaseLabels(ids, { deadline: context.deadline })
  if (failed) context.onUnavailable?.('discogs')
  context.trace?.(`discogs: ${ids.length} album pressings read for labels: ${labels.join(', ') || 'none'}`)
  return rankSongs(inputs, { ...rank, labels: [...new Set([...rank.labels, ...labels])] })
}

const TOPIC_UPLOADER = /\s-\s*topic$/i

/**
 * Groups named after the artist (./ownEnsembles). MusicBrainz's "member
 * of band" links come with the artist record; on a miss with untrusted
 * Topic audio, the Discogs artist pages' group lists are read too and
 * the ranking runs again (Dec 8, 2026: Joe Henderson's Blue Note records
 * play from "Joe Henderson Quintet - Topic").
 */
async function trustedThroughGroups(
  inputs: readonly RankedInput[],
  context: SongContext,
  rank: RankContext,
  names: readonly string[],
): Promise<{ songs: DiscoverSong[]; rank: RankContext }> {
  const ids = discogsIdsOf(context.relations)
  const untrustedTopic = inputs.some(
    (input) =>
      input.source === 'discogs' &&
      input.playable &&
      !input.nonMusic &&
      !input.broadcast &&
      TOPIC_UPLOADER.test(input.uploader) &&
      !isTrustedUploader(input.uploader, rank.aliases, rank.labels, rank.ensembles),
  )
  if (ids.length === 0 || !untrustedTopic) return { songs: [], rank }
  const { groups, failed } = await discogsArtistGroups(ids, { deadline: context.deadline })
  if (failed) context.onUnavailable?.('discogs')
  const own = groups.filter((group) => ownEnsembleKeys([group], names).size > 0)
  context.trace?.(`discogs: ${groups.length} groups listed; named after the artist: ${own.join(', ') || 'none'}`)
  if (own.length === 0) return { songs: [], rank }
  const next = { ...rank, ensembles: new Set([...(rank.ensembles ?? []), ...ownEnsembleKeys(own, names)]) }
  return { songs: rankSongs(inputs, next), rank: next }
}

/** On a miss: the labels of the albums' main pressings, then the artist's own groups. */
async function trustedOnMiss(
  all: readonly RankedInput[],
  pressings: ReadonlyMap<string, number>,
  context: SongContext,
  rank: RankContext,
  names: readonly string[],
): Promise<{ songs: DiscoverSong[]; rank: RankContext }> {
  if (Date.now() > context.deadline) return { songs: [], rank }
  const viaLabels = await trustedThroughPressings(all, pressings, context, rank)
  if (viaLabels.length > 0 || Date.now() > context.deadline) return { songs: viaLabels, rank }
  return trustedThroughGroups(all, context, rank, names)
}

/**
 * The uploaders among the songs that are trusted ONLY through the
 * own-group rule — the ones the run log marks for the hand-check.
 */
export function groupChannelsOf(songs: readonly DiscoverSong[], rank: RankContext): string[] {
  if (!rank.ensembles?.size) return []
  const channels = new Set(songs.filter((song) => song.source === 'discogs').map((song) => song.uploader))
  return [...channels].filter(
    (channel) =>
      !isTrustedUploader(channel, rank.aliases, rank.labels) &&
      isTrustedUploader(channel, rank.aliases, rank.labels, rank.ensembles),
  )
}

/** The artist's own groups MusicBrainz lists, as the ranking's starting point. */
function startingRank(context: SongContext, aliases: ReadonlySet<string>, names: readonly string[]): RankContext {
  const bands = mbBandNames(context.relations).filter((band) => ownEnsembleKeys([band], names).size > 0)
  if (bands.length > 0) context.trace?.(`musicbrainz: the artist's own groups: ${bands.join(', ')}`)
  return { name: context.name, aliases, knownFor: context.knownFor, labels: [], ensembles: ownEnsembleKeys(bands, names) }
}

/**
 * Full resolution for one artist: every verified song, best first
 * (rankSongs) — the first is the pick's song, the rest "more from this
 * artist". Never throws: an empty list is the honest miss.
 */
export async function resolveDiscoverSongs(context: SongContext): Promise<DiscoverSong[]> {
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return []
  // A search the run's deadline cut short is not a verdict: retried next run.
  const cutShort = (): boolean => {
    if (Date.now() <= context.deadline) return false
    context.onUnavailable?.('deadline')
    return true
  }
  if (cutShort()) return []
  const aliases = new Set(context.aliases.map(normalizeName).filter((key) => key !== ''))
  const names = [context.name, ...(context.ownNames ?? [])]
  const rank = startingRank(context, aliases, names)
  try {
    const [discogs, channel] = await Promise.all([
      fromDiscogs(context, aliases),
      fromChannel(context, apiKey, aliases),
    ])
    const context2 = { ...rank, labels: discogs.labels }
    const ordered = preRank(dedupe([...channel, ...discogs.found]), context2)
    const checked = ordered.slice(0, MAX_CHECKED)
    if (checked.length === 0) {
      cutShort()
      context.trace?.('result: no verified candidate video on either path')
      return []
    }
    const inputs = await checkCandidates(checked, apiKey, context, context2)
    let all = inputs
    let ranked: RankContext = context2
    let pressings = discogs.pressings
    let songs = rankSongs(inputs, context2)
    if (songs.length === 0 && discogs.stoppedEarly && Date.now() <= context.deadline) {
      // The early stop counts title matches, not uploads that play: one
      // album of fan uploads or dead Topic tracks ended the read (Oct 27,
      // 2026: Doves, Snarky Puppy, Okkervil River skipped "no playable
      // song"). A miss reads the records left before it is a verdict.
      context.trace?.('discogs: nothing passed — reading the records past the early stop')
      const more = await fromDiscogs(context, aliases, new Set(discogs.read))
      ranked = { ...rank, labels: [...new Set([...discogs.labels, ...more.labels])] }
      pressings = new Map([...discogs.pressings, ...more.pressings])
      const seen = new Set(inputs.map((input) => input.videoId))
      // First-read candidates past the checked 50 get their turn too.
      const fresh = preRank(dedupe([...ordered.slice(MAX_CHECKED), ...more.found]), ranked)
        .filter((entry) => !seen.has(entry.videoId))
        .slice(0, MAX_CHECKED)
      if (fresh.length > 0) all = [...inputs, ...(await checkCandidates(fresh, apiKey, context, ranked))]
      songs = rankSongs(all, ranked)
    }
    if (songs.length === 0) {
      const missed = await trustedOnMiss(all, pressings, context, ranked, names)
      songs = missed.songs
      ranked = missed.rank
    }
    for (const channel of groupChannelsOf(songs, ranked)) context.onGroupChannel?.(channel)
    if (songs.length === 0) cutShort()
    context.trace?.(
      songs[0]
        ? `result: ${songs[0].kind} "${songs[0].uploadTitle}" (+${songs.length - 1} more)`
        : 'result: every candidate was ruled out',
    )
    return songs
  } catch (error) {
    console.error(`discover song for ${context.name} failed:`, error)
    context.onUnavailable?.('song lookup')
    return []
  }
}
