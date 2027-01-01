# /refresh-earclef — the weekly zero-wallet content refresh

Run weekly or biweekly in Claude Code on the owner's plan. ALL model work
happens IN THIS SESSION (zero API wallet); the live site only ever serves
committed files and cached Blobs. Never create server-side scheduled AI
jobs. One commit/push at the end; update the handoff's refresh log line.

Read EAR_CLEF_HANDOFF.md §7 first. Check `git status` — coordinate with
any other session mid-work before committing.

## Phase A — feed blurb freshness (every missing blurb, every run)

EVERY item in the snapshot that lacks a blurb gets one this run, not
just the top of the feed. The default feed shows the newest 50, but the
tier and "following" filters reach the whole 600-item snapshot, and
misses left for "next runs" pile up: Jul 30 filled 120 of 397 and Aug 6
the newest 60 of 318, and after five skipped weeks Sep 16 found 399.
Only this phase ever writes blurbs, so whatever it leaves stays missing.

1. `node scripts/list-blurb-misses.mjs` → JSON list of EVERY snapshot
   item whose blurb cache entry is missing (probes the whole prod
   snapshot against the cache; roster growth and new uploads are the
   usual sources). Note the count for the log.
2. Write ALL the missing blurbs IN-SESSION. Rules (same as the farm):
   metadata + general knowledge ONLY, never scraped text; name
   collaborators only when certain; 1–2 sentences; specific when you
   know the release, honest metadata-derived when you don't. A few
   hundred is normal after a gap or a roster expansion; finish them
   before Phase B.
3. Seed via `POST https://earclef.com/api/studio/seed-blurbs` with
   `x-owner-key` (OWNER_KEY in .env.local), body
   `{"blurbs": {"v2/<slug>/<type>/<normalizedTitle>": "text", ...}}`,
   ≤60 keys per batch. Verify: re-run the miss lister → it must print
   an EMPTY list. Anything left: write and seed it, then re-run again.
4. The feed snapshot itself self-rebuilds every night server-side (no
   AI): `feed-snapshot-schedule` ticks every hour at :20 UTC, the 00:20
   tick starts the rebuild (~20 min across chained batches), and later
   ticks exit "fresh" — or re-trigger a stale snapshot / resume a parked
   chain. Check it with
   `curl -H "x-owner-key: $OWNER_KEY" https://earclef.com/api/studio/feed-status`
   (builtAt, isFresh, progress, lock; the public /api/feed/snapshot is
   CDN-cached up to 3h and can show an older builtAt than the store).
   `isFresh: false` with no progress after ~01:00 UTC means the ticks are
   not reaching the site: read the Netlify function log for
   `feed-snapshot-schedule` (Netlify → the site → Logs → Functions);
   every tick logs one line saying fresh/stale and whether the trigger
   was accepted. Rebuild by hand only after that:
   `curl -X POST https://earclef.com/.netlify/functions/feed-snapshot-background`
   (202 = accepted; watch feed-status until progress clears). After ANY
   rebuild, re-run the miss lister — a rebuild rotates new items in — and
   cover those too, back to an empty list.

## Phase B — "What was playing" combos (~15 min)

1. Pick 1–3 combos from the researched queue in the handoff (next up:
   Cuba 1950s, Japan/Oricon 1968+, Australia, Sweden, Italy; then
   whatever new research surfaces). One combo done well beats three
   done thin.
2. THE GATE (unchanged): kind "charted" only where a real chart archive
   backs every item note; otherwise "documented" touchstones with an
   honest basis line, NO rankings. Verify every source URL live
   (curl 200 with browser UA); grep item-level facts on the cited pages
   (chart positions, years, performers) — never from memory. Spawn a
   research agent for anything not already researched in the handoff.
3. Append entries to lib/explore/playing.json (schema in playing.ts).
   Sanity-check era matching with the node snippet pattern from the
   handoff (overlap boundaries, full-range sweeps). No code changes
   needed — the route serves the committed file.
4. YEAR-ROLL PASS: the four 2020-on "through the present" combos
   (US, GB, DE, ES) — check the Wikipedia number-one list tables for
   new #1 records/milestones since the last refresh; extend `to:` at
   year boundaries. Table-greps only, no invention. Most weeks: no-op.
   At a year boundary also raise YEAR_MAX in lib/explore/counts.ts (the
   year slider's last year; counts.test.ts fails while a card runs past it).

## Phase C — story cards for new artists (optional, own session if big)

Check coverage: roster slugs in content/ vs slugs in
lib/stories/cards.json. A handful of gaps → generate in-session under
the farm's gate rules (tiered authority, trim-don't-reject, no drafts).
A large gap (10+ artists) → note it and run a dedicated session or the
farm in CLI mode (requires the one-time `claude /login` in a plain
terminal; see handoff).

## Phase D — self-filed artists (~5 min, only when the inbox has any)

Artists who followed /get-on-the-map email oneskyally@gmail.com with
their MusicBrainz link (and, for the cap bypass, a page they control).

1. For every country named in the inbox:
   `node scripts/build-country-data.mjs --only XX --refresh` (merge is
   monotonic; a re-sweep only ever adds rows). A US-state / UK-nation
   artist also needs the region pass: `node scripts/build-state-data.mjs
   --region US-XX`.
2. Cap bypass (only when the country file says `truncated: true`, or
   the artist asks): `node scripts/self-filed.mjs mint <mbid> --url
   <page>` → reply with the printed token; once they say it is posted,
   `node scripts/self-filed.mjs verify <mbid>`. Entries are served ONLY
   with url + token + verifiedAt all present — never hand-edit
   verifiedAt. Refused hosts (musicbrainz, discogs, wikidata,
   wikipedia, earclef) are refused on purpose: proof of control, not
   proof of an account.
3. `node scripts/self-filed.mjs refresh` re-reads MusicBrainz fields
   (career years, tags) for verified rows.
4. Reply to each artist with what actually happened: listed, pinned, or
   why not (usually: no Area or no begin date on their record).

## Phase E — Discover picks (~10 min of attention; checks run in the background)

Discover is stocked here and ONLY here — no model call anywhere on the
site, no nightly job (owner ruling, Oct 15 2026). Two lists: SHARED,
one set of 12 a day for everyone (when it runs out, earlier sets come
back "from the archive" — never empty, never a paid fallback); OWNER,
the owner's own sets of 8, one per day they visit, from the rows in
their linked account (when it runs out they see the shared picks).
Each refresh adds up to two weeks of sets per list, growing toward 60
shared days / 30 owner sets. Start the checks EARLY — right after
Phase A's miss list — so they run while you write blurbs.

1. `npm run discover-stock -- recheck` — drops stocked songs whose
   YouTube video died (the pick stays, with its link; a dead song also
   leaves "more from this artist"), and refreshes the upload title and
   channel kept for every other stocked video, so nothing stored from
   the YouTube API is older than 30 days. ~25 units per 1,250 videos.
   Never skip it. A pick whose OWN video died and that still has a live
   "more" song is not dropped: recheck proposes its next verified song
   (owner, Nov 28 2026: "move its next verified song up after a
   hand-check"). Run `npm run discover-stock -- promote` — it prints
   each proposal with what YouTube says (oEmbed); check the uploader is
   the artist, their Topic/VEVO channel or a label and the title is the
   song, delete any that fail from data/discover-stock/promote.json,
   then `promote --apply`. Log "N promoted, M refused".
1b. `npm run discover-stock -- enrich` in the BACKGROUND (owner, Nov 28
   2026: "more from this artist" + the "Listen on" links). New picks
   get both at `verify`; this reads any stocked artist still without
   them, already-shown picks first, by the stored MusicBrainz id (~10 s
   an artist, a few units each, no searches), uploads in batches, and
   ends with a list of stocked songs that no longer pass today's rules.
   HAND-CHECK each one (oEmbed: the uploader is the artist, their
   Topic/VEVO channel or a label; the title is the song) and swap it
   with `replace-songs`, never automatically. Hand-check a random sample
   of 40 "more" songs the same way and log what it found.
2. `npm run discover-stock -- plan` — reads what is ready on the site
   and writes `data/discover-stock/brief-shared.txt` and
   `brief-owner.txt` (counts include a margin for failures). Nothing to
   add → skip to the log line.
3. Write the candidates IN-SESSION, following each brief exactly, into
   `data/discover-stock/candidates.json` as
   `{"shared": [...], "owner": [...]}`, each entry
   `{"name", "why", "knownFor", "connectsTo": ["<roster id>", …]}`.
   Real artists you are confident exist, names exactly as credited,
   genuinely lesser-known, never on the roster or in the brief's
   already-stocked list; "why" names the roster artist it connects to;
   the shared list spreads across the WHOLE roster; the owner list
   follows their rows. Write them in batches if it is long.
4. `npm run discover-stock -- verify` in the BACKGROUND (default 90-min
   budget; `--minutes N` to change). Each candidate is checked like
   every Discover pick: MusicBrainz by exact name, the knownFor title in
   their catalogue, a verified playable song (Discogs record videos
   with DISCOGS_TOKEN — the knownFor record, then the artist's studio
   albums from MusicBrainz, then other albums; up to 25 records, stopping once 8
   songs match by title; when none of those plays from a trusted
   uploader, the rest of the records are read before it is a miss —
   then their own channel). ~15–30 s a pick. ONLY picks
   with a verified playable song are stocked (owner ruling, Oct 15
   2026: same rule as Songs about this place); the rest are skipped and
   logged with the reason ("no playable song", "not on MusicBrainz",
   "no catalogue", "on the roster"). "musicbrainz unavailable" and "song
   lookup unavailable" are not verdicts: MusicBrainz, Discogs or YouTube
   did not answer, and the next `verify` run tries that candidate again.
   A burst of quick "no playable song" skips for artists with obvious
   videos means an upstream call is failing — trace one with `why`. Progress is saved after every
   pick — out of time or interrupted, run it again and it continues.
   Candidates ran out short of the target → write a few more and verify
   again, or upload what is done.
5. A skip that looks wrong (the artist plainly has official videos) →
   `npm run discover-stock -- why "<artist>" "<knownFor>"` prints every
   step: the Discogs records read, each video and whether its title
   passed, the channel path, each candidate's playability and trust,
   and the verdict. Fix the cause in the matcher if it is a matching
   gap; never hand-add a song.
5b. OWN-GROUP CHANNELS (owner, Dec 8 2026: "It must still be the right
   artist's music"): a song may play from the artist's own group's
   "- Topic" channel ("Joe Henderson Quintet - Topic") when MusicBrainz
   or Discogs says they belong to that group AND it is named after them
   alone (lib/discover/ownEnsembles: no duos, no sideman bands, no
   short one-word names). The verify log marks such a pick "via own
   group channel: …", and the mark is kept ON the waiting pick:
   `upload` holds it, across refreshes, until it is hand-checked. Check
   EVERY marked pick's song and its "more" songs from that channel
   (videos.list: the "Provided to YouTube" description credits the
   artist and the release is theirs), then
   `npm run discover-stock -- hand-checked "<artist>"`, or
   `hand-checked "<artist>" --drop` for one that fails. Log "N
   group-channel picks, M kept". `enrich` never adds such songs (it
   uploads as it goes).
6. `npm run discover-stock -- upload` — sends FULL sets only; leftovers
   wait in `verified.json` for the next refresh. The upload refuses any
   pick without a song, and the site never shows one.
7. `npm run discover-stock -- status` → note "shared N days ahead,
   owner N sets" for the log line.

## Phase F — Songs about this place: the weekly re-check (~1 min, every run)

Low priority, keep-alive only (owner, Nov 28 2026): "Only keep the small
weekly re-check of the videos already listed, so it stays within the
30-day rule. Don't spend time or searches growing it." No new songs, no
searches, no rebuild (scripts/verify-songs-about-play.mjs runs only when
the owner asks).

    node --import ./scripts/test/resolve-ts.mjs --env-file=.env.local scripts/recheck-songs-about.mjs

About 25 units (one videos.list per 50 listed videos). Every song whose
video no longer plays here comes off; the file's `videosCheckedAt` is
stamped. Never skip it two runs in a row: a listed video must not go 30
days without YouTube vouching for it. Commit
lib/explore/songs-about-places.json (and, when songs came off, the
regenerated lib/explore/cultures.json and lib/artist/start-here.json
that `npm run build` writes). Log line: "Songs-about: N checked, M off".

## Phase G — at least one full artist page from the owner's follows (every run)

Owner rule (Nov 28 2026): "every time I run the weekly refresh, add at
least 1 full artist page, taken from the artists I follow who don't
have a page yet." Not optional, not "if there is time": a run that
adds no page has not finished.

1. List them (oldest follow first):
   `curl -s -H "x-owner-key: $OWNER_KEY" https://earclef.com/api/studio`
   → `waiting` = the owner's followed artists with no page
   ({mbid, name, tier}). Empty list → say so in the log; nothing to
   build this run.
2. Take the FIRST one and run the full /add-artist pipeline
   (.claude/commands/add-artist.md) for that exact MusicBrainz id — same
   verified research, same bar as every roster page, tier
   "on-the-radar" unless the owner's row for them says otherwise (use
   the `tier` from the list). The id is the identity: never swap in a
   namesake.
3. If the research cannot verify a page for them (no MBID match, no
   official channel and no verified video), do not ship a thin page:
   say why in the log and take the next one in the list. More than one
   page is welcome when time allows.
4. Nothing to move by hand: once the page deploys, the owner's follow
   becomes the page's follow, in the same row, the next time their
   account is read (lib/fans/artistKeys promoteRostered). After the
   deploy, re-run step 1 and confirm the artist has left `waiting`.
   Log line: "Pages: <name> added (N still waiting)".

## Close out

- `node scripts/validate-content.mjs` + `npm run build` must pass.
- One commit/push (playing.json, any content, this doc if amended).
- Update the handoff refresh-log line: date, blurb misses found →
  seeded → remaining (remaining must be 0), combos added, year-roll
  result, story-card coverage status, Discover stock (shared days
  ahead, owner sets ready, verified/checked, songs dropped),
  Songs-about re-check (checked, off), pages added from follows (and
  how many still wait).
- Post-deploy: probe one new combo on earclef.com and one seeded blurb,
  and check the Discover row on /artists says "Today's picks for
  everyone" (not "From the archive").
