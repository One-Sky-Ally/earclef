/**
 * The hand-check on own-group Topic songs (owner, Dec 8 2026: "It must
 * still be the right artist's music, so hand-check a sample before
 * stocking anything it adds"). `verify` keeps the group channels ON the
 * waiting pick in verified.json, so a pick verified in one refresh and
 * uploaded in a later one is still never stocked unchecked: `upload`
 * holds a marked pick until `hand-checked` records the check. Neither
 * mark leaves the machine.
 */

interface Marked {
  /** Uploaders the pick's songs play from only as the artist's own group's Topic channel. */
  groupChannels?: readonly string[]
  /** The day a person hand-checked those songs (YYYY-MM-DD). */
  handChecked?: string
}

export function needsHandCheck(pick: Marked): boolean {
  return (pick.groupChannels?.length ?? 0) > 0 && !pick.handChecked
}

export function markHandChecked<T extends Marked>(pick: T, day: string): T {
  return { ...pick, handChecked: day }
}

/** The pick as the site stores it: the local marks stay on this machine. */
const LOCAL_MARKS = new Set(['groupChannels', 'handChecked'])

export function forUpload<T extends Marked>(pick: T): Omit<T, 'groupChannels' | 'handChecked'> {
  return Object.fromEntries(Object.entries(pick).filter(([key]) => !LOCAL_MARKS.has(key))) as Omit<
    T,
    'groupChannels' | 'handChecked'
  >
}

/**
 * `enrich` uploads as it goes, so it never adds a song that plays only
 * from a group channel: those come in through `verify`, hand-checked.
 */
export function withoutGroupSongs<T extends { uploader: string }>(
  more: readonly T[],
  groupChannels: readonly string[],
): { more: T[]; leftOut: number } {
  const kept = more.filter((song) => !groupChannels.includes(song.uploader))
  return { more: kept, leftOut: more.length - kept.length }
}
