/**
 * WHICH verified upload a Discover card plays (owner rulings, Oct 11
 * 2026: "preferably an official music video"; "a trusted-uploader audio
 * track is OK when there's no official video").
 *
 * None of this is identity — identity is settled before these run (the
 * record-level Discogs bar in ./songIdentity, or the artist's own MB-
 * linked channel). These rank and prune: they pick WHICH video, never
 * WHO. All markers are read against the ANNOTATION only (the upload
 * title minus the artist prefix and the matched work title, see
 * ./contentGates annotationOf), so a song named "Official Video" or
 * "Live" is never misread.
 */
import { annotationOf } from './contentGates'
import { normalizeName } from './titleVariants'

export type UploadKind = 'official-video' | 'audio' | 'video'

/**
 * How channels label the OFFICIAL MUSIC VIDEO, across the site's
 * languages (measured Oct 11 2026 on 21 Discover picks + the Sep 28
 * "clip" finding). A bare "clip" is NOT here: as a ranking it would lift
 * fan clips over official audio, and only the paired forms are
 * unambiguous.
 */
export const OFFICIAL_VIDEO_MARKERS =
  /(?<![\p{L}\p{N}])(official (music |hd |4k )?video|official (video )?clip|video oficial|videoclip oficial|video clip oficial|clip officiel|vid[eé]o officielle|official mv|m\/v|offizielles (musik)?video|video ufficiale|videoclipe oficial|official promo)(?![\p{L}\p{N}])/iu

/**
 * "Music video" WITHOUT "official": the artist's or their label's own
 * upload says it plainly, but so does any fan who set the record to
 * pictures (Nov 28 2026: Zager & Evans played "In The Year 2525 - COVID
 * Massive LOCKDOWN- music video clip in 2020" by VietView, labelled
 * Official video). It counts as official only from a trusted uploader.
 */
export const MUSIC_VIDEO_MARKER = /(?<![\p{L}\p{N}])music video(?![\p{L}\p{N}])/iu

/** Audio-only or lyric uploads: the record, without a film. */
export const AUDIO_MARKERS =
  /(?<![\p{L}\p{N}])(official audio|audio|lyric video|lyrics|visuali[sz]er|audio oficial|audio officiel|official stream)(?![\p{L}\p{N}])/iu

/**
 * A whole record is not a song. "Full Album" uploads pass the identity
 * bar (the record's title is on the record) and every content gate (it
 * IS music) — this is the one place the card's own meaning rules.
 */
// `full film`, `concert film`, `tiny desk concert` added Nov 28 2026: The
// Antlers' own "Green To Gold (Full Film)" came up as a song.
export const WHOLE_RECORD_MARKERS =
  /(?<![\p{L}\p{N}])(full ?album|full ?ep|full ?lp|full film|concert film|tiny desk concert|complete album|album completo|[áa]lbum completo|full set|full concert|full show|full live|full performance|full session|entire album|whole album|album stream|mixtape|discografia|discography)(?![\p{L}\p{N}])/iu

const TOPIC_CHANNEL = /\s-\s*topic$/i

export function uploadKindOf(
  uploadTitle: string,
  workTitle: string,
  artistName: string,
  uploader?: string,
  /** The uploader is the artist, their own channel or a label credited on their records. */
  trusted = false,
): UploadKind {
  const annotation = annotationOf(uploadTitle, workTitle, artistName)
  if (OFFICIAL_VIDEO_MARKERS.test(annotation)) return 'official-video'
  if (trusted && MUSIC_VIDEO_MARKER.test(annotation)) return 'official-video'
  if (AUDIO_MARKERS.test(annotation)) return 'audio'
  // A "- Topic" channel is YouTube's auto-generated audio of the record.
  if (uploader && TOPIC_CHANNEL.test(uploader)) return 'audio'
  return 'video'
}

export function isWholeRecordUpload(
  uploadTitle: string,
  workTitle: string,
  artistName: string,
): boolean {
  return WHOLE_RECORD_MARKERS.test(annotationOf(uploadTitle, workTitle, artistName))
}

/**
 * Organisation words that a channel name adds to or drops from the
 * entity it stands for: "DaptoneRecords" is Daptone Records, which is
 * "Daptone"; "MipsoVEVO" is Mipso's VEVO channel. Stripped
 * SYMMETRICALLY from both sides, and the remainder must be EQUAL —
 * this widens the alias set, never the comparison.
 */
const ORG_WORDS = /(records|recordings|recordingco|musik|music|label|official|vevo|tv|ltd|inc)+$/

function orgKeys(value: string): Set<string> {
  const full = normalizeName(value)
  if (!full) return new Set()
  const bare = full.replace(ORG_WORDS, '')
  return new Set(bare ? [full, bare] : [full])
}

/**
 * "And", "&" and "+" between two words join the same names: YouTube's
 * "Mimi And Richard Farina - Topic" is MusicBrainz's "Mimi & Richard
 * Fariña" (Nov 25, 2026: the Fariñas were skipped as "uploader not
 * trusted"). A channel name is read with the connector as "and" and
 * without it; each reading must still EQUAL an alias — a connector only
 * counts as a whole word between spaces, so "Brand" stays "Brand".
 */
const CONNECTOR = /\s+(?:and|&|\+)\s+/gi

function connectorForms(value: string): string[] {
  return [...new Set([value, value.replace(CONNECTOR, ' and '), value.replace(CONNECTOR, ' ')])]
}

/**
 * Uploaders whose non-official upload may still play: the artist
 * (their own, VEVO, "official" or Topic channel) or a label credited on
 * their Discogs records. Exact equality after the symmetric org-word
 * strip; an empty channel name trusts nothing.
 */
export function isTrustedUploader(
  channelTitle: string | undefined,
  aliases: ReadonlySet<string>,
  labels: readonly string[],
  /**
   * Keys of the artist's OWN groups (../discover/ownEnsembles): their
   * "- Topic" channels are the artist's record audio too. Topic only.
   */
  ensembles: ReadonlySet<string> = new Set(),
): boolean {
  if (!channelTitle) return false
  const topic = channelTitle.match(/^(.*?)\s-\s*topic$/i)
  if (topic) {
    return connectorForms(topic[1]).some((form) => {
      const key = normalizeName(form)
      return aliases.has(key) || ensembles.has(key)
    })
  }
  const channel = new Set(connectorForms(channelTitle).flatMap((form) => [...orgKeys(form)]))
  for (const alias of aliases) {
    if (channel.has(alias)) return true
  }
  for (const label of labels) {
    for (const key of orgKeys(label)) {
      if (channel.has(key)) return true
    }
  }
  return false
}
