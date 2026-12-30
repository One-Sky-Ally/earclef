import readySongs from './ready-songs.json'

/**
 * Songs already verified for On this day (id-anchored to the artist and
 * the release, playability-checked), by artist: a place queue can start
 * on one with no lookup. Built by scripts/build-quick-start.mjs.
 * Server-only — the file never ships to the browser.
 */

/** [videoId, song, year of the original release] */
export type ReadySong = [string, string, number]

const SONGS = readySongs as unknown as Record<string, ReadySong[]>

export function readySongsFor(mbid: string): ReadySong[] {
  return Object.hasOwn(SONGS, mbid) ? SONGS[mbid] : []
}
