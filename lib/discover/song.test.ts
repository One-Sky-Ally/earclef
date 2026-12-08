/**
 * Discover song ranking over verified, playable candidates: official
 * video → trusted audio → trusted video; the pick's knownFor title wins
 * ties; whole-record uploads and untrusted non-official uploads are out.
 *   node --test lib/discover/song.test.ts
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chooseSong, rankSongs, type RankedInput } from './song.ts'
import { aliasKeysOf } from '../play/titleVariants.ts'

const base = (over: Partial<RankedInput>): RankedInput => ({
  videoId: 'xxxxxxxxxxx',
  uploadTitle: 'Artist - Song',
  songTitle: 'Song',
  release: 'Album',
  source: 'discogs',
  uploader: 'Someone',
  playable: true,
  nonMusic: false,
  ...over,
})
const ctx = { name: 'Mipso', aliases: aliasKeysOf(['Mipso']), knownFor: 'Edges Run', labels: ['Rounder'] }

test('an official video wins over trusted audio, from any uploader', () => {
  const song = chooseSong(
    [
      base({ videoId: 'aaaaaaaaaaa', uploadTitle: 'Mipso - Edges Run (Official Audio)', songTitle: 'Edges Run', uploader: 'Mipso' }),
      base({ videoId: 'bbbbbbbbbbb', uploadTitle: 'Mipso - Hey, Coyote (Official Music Video)', songTitle: 'Hey, Coyote', uploader: 'MipsoVEVO' }),
    ],
    ctx,
  )
  assert.equal(song?.videoId, 'bbbbbbbbbbb')
  assert.equal(song?.kind, 'official-video')
  assert.equal(song?.title, 'Hey, Coyote')
})

test('without an official video, audio from a trusted uploader plays; a fan upload does not', () => {
  const fan = base({ videoId: 'ccccccccccc', uploadTitle: 'Mipso - Edges Run', songTitle: 'Edges Run', uploader: 'Norbert Tebarts' })
  assert.equal(chooseSong([fan], ctx), null)
  const topic = base({ videoId: 'ddddddddddd', uploadTitle: 'Edges Run', songTitle: 'Edges Run', uploader: 'Mipso - Topic' })
  const label = base({ videoId: 'eeeeeeeeeee', uploadTitle: 'Mipso - Coming Down the Mountain', songTitle: 'Coming Down the Mountain', uploader: 'Rounder' })
  const song = chooseSong([fan, label, topic], ctx)
  assert.equal(song?.videoId, 'ddddddddddd')
  assert.equal(song?.kind, 'audio')
})

test("the artist's own channel is trusted by construction", () => {
  const own = base({ videoId: 'fffffffffff', uploadTitle: 'Tisnant an Chatma', songTitle: 'Tisnant an Chatma', source: 'channel', uploader: 'Tamikrest official' })
  const song = chooseSong([own], { ...ctx, name: 'Tamikrest', aliases: aliasKeysOf(['Tamikrest']), labels: [] })
  assert.equal(song?.videoId, 'fffffffffff')
  assert.equal(song?.kind, 'video')
})

test('within a tier the knownFor title leads; unplayable, non-music and whole-record uploads never play', () => {
  const other = base({ videoId: 'ggggggggggg', uploadTitle: 'Mipso - Hey, Coyote (Official Video)', songTitle: 'Hey, Coyote' })
  const known = base({ videoId: 'hhhhhhhhhhh', uploadTitle: 'Mipso - Edges Run (Official Video)', songTitle: 'Edges Run' })
  assert.equal(chooseSong([other, known], ctx)?.videoId, 'hhhhhhhhhhh')
  assert.equal(chooseSong([base({ ...known, playable: false })], ctx), null)
  assert.equal(chooseSong([base({ ...known, nonMusic: true })], ctx), null)
  assert.equal(chooseSong([base({ uploadTitle: 'Mipso - Edges Run (Full Album) [Official Video]', songTitle: 'Edges Run' })], ctx), null)
})

test('a gone or forbidden channel is an answer; quota, server errors and drops are not', async () => {
  const { channelFailureIsTransient } = await import('./song.ts')
  const { QuotaError } = await import('../play/channelSongs.ts')
  assert.equal(channelFailureIsTransient(new Error('YouTube HTTP 404')), false)
  assert.equal(channelFailureIsTransient(new Error('YouTube 403')), false)
  assert.equal(channelFailureIsTransient(new QuotaError()), true)
  assert.equal(channelFailureIsTransient(new Error('YouTube HTTP 503')), true)
  assert.equal(channelFailureIsTransient(new TypeError('fetch failed')), true)
})

/** Discogs routes by path and YouTube videos.list by id, with env restored after. */
async function withMockedApis<T>(
  routes: Record<string, unknown>,
  uploaderOf: (videoId: string) => string,
  run: () => Promise<T>,
): Promise<T> {
  const original = globalThis.fetch
  const saved = { YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY, DISCOGS_TOKEN: process.env.DISCOGS_TOKEN }
  process.env.YOUTUBE_API_KEY = 'test'
  process.env.DISCOGS_TOKEN = 'test'
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input))
    if (url.hostname === 'www.googleapis.com') {
      const items = (url.searchParams.get('id') ?? '').split(',').map((id) => ({
        id,
        snippet: { title: '', description: '', channelTitle: uploaderOf(id) },
        status: { embeddable: true, privacyStatus: 'public' },
        contentDetails: { duration: 'PT4M' },
      }))
      return new Response(JSON.stringify({ items }), { status: 200 })
    }
    const body = routes[url.pathname]
    return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 })
  }) as typeof fetch
  try {
    return await run()
  } finally {
    globalThis.fetch = original
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
}

const discogsArtist = [{ type: 'discogs', url: { resource: 'https://www.discogs.com/artist/1' } }]

test('a miss after an early stop reads on: fan uploads on the first album do not end the search', async () => {
  const { resolveDiscoverSongs } = await import('./song.ts')
  const tracks = ['Edges Run', 'Hey Coyote', 'Louise', 'Bad Penny', 'Momma', 'People Change', 'Fine Thing', 'Marianne']
  const fanIds = tracks.map((_, i) => `fan${String(i).padStart(8, '0')}`)
  const officialId = 'official000'
  const routes = {
    '/artists/1/releases': {
      releases: [
        { id: 11, title: 'Edges Run', type: 'master', role: 'Main', year: 2017 },
        { id: 12, title: 'Coming Down the Mountain', type: 'master', role: 'Main', year: 2016 },
      ],
    },
    '/masters/11': {
      id: 11,
      title: 'Edges Run',
      artists: [{ id: 1 }],
      tracklist: tracks.map((title) => ({ title, type_: 'track' })),
      videos: tracks.map((title, i) => ({ uri: `https://www.youtube.com/watch?v=${fanIds[i]}`, title: `Mipso - ${title}` })),
    },
    '/masters/12': {
      id: 12,
      title: 'Coming Down the Mountain',
      artists: [{ id: 1 }],
      tracklist: [{ title: 'Water Runs Red', type_: 'track' }],
      videos: [{ uri: `https://www.youtube.com/watch?v=${officialId}`, title: 'Mipso - Water Runs Red (Official Video)' }],
    },
  }
  const [song] = await withMockedApis(routes, (id) => (id === officialId ? 'MipsoVEVO' : 'A Fan'), () =>
    resolveDiscoverSongs({
      name: 'Mipso',
      knownFor: 'Edges Run',
      relations: discogsArtist,
      aliases: ['Mipso'],
      titles: ['Edges Run', 'Coming Down the Mountain'],
      deadline: Date.now() + 60_000,
      maxRecords: 25,
    }),
  )
  assert.equal(song?.videoId, officialId)
  assert.equal(song?.kind, 'official-video')
})

test("a label's own upload of a master-based album is trusted through the album's pressing", async () => {
  const { resolveDiscoverSongs } = await import('./song.ts')
  // Discogs masters carry no label names: Brownswood's Black Focus uploads
  // read "uploader not trusted" (Yussef Kamaal, Oct 27 2026).
  const routes = {
    '/artists/1/releases': { releases: [{ id: 11, title: 'Black Focus', type: 'master', role: 'Main', year: 2016 }] },
    '/masters/11': {
      id: 11,
      title: 'Black Focus',
      main_release: 99,
      artists: [{ id: 1 }],
      tracklist: [{ title: 'Lowrider', type_: 'track' }, { title: "Mansur's Message", type_: 'track' }],
      videos: [
        { uri: 'https://www.youtube.com/watch?v=lowrider000', title: 'Yussef Kamaal - Lowrider' },
        { uri: 'https://www.youtube.com/watch?v=mansur00000', title: "Yussef Kamaal - Mansur's Message" },
      ],
    },
    '/releases/99': { id: 99, title: 'Black Focus', labels: [{ name: 'Brownswood Recordings' }] },
  }
  const [song] = await withMockedApis(routes, () => 'Brownswood Recordings', () =>
    resolveDiscoverSongs({
      name: 'Yussef Kamaal',
      knownFor: 'Black Focus',
      relations: discogsArtist,
      aliases: ['Yussef Kamaal'],
      titles: ['Black Focus'],
      deadline: Date.now() + 60_000,
      maxRecords: 25,
    }),
  )
  assert.equal(song?.uploader, 'Brownswood Recordings')
  assert.equal(song?.title, 'Lowrider')
})

test('a search cut off by the run deadline is not a verdict', async () => {
  const { resolveDiscoverSongs } = await import('./song.ts')
  const saved = process.env.YOUTUBE_API_KEY
  process.env.YOUTUBE_API_KEY = 'test'
  const unavailable: string[] = []
  try {
    const songs = await resolveDiscoverSongs({
      name: 'Mipso',
      knownFor: 'Edges Run',
      relations: discogsArtist,
      aliases: ['Mipso'],
      titles: ['Edges Run'],
      deadline: Date.now() - 1,
      onUnavailable: (where) => unavailable.push(where),
    })
    assert.deepEqual(songs, [])
    assert.deepEqual(unavailable, ['deadline'])
  } finally {
    if (saved === undefined) delete process.env.YOUTUBE_API_KEY
    else process.env.YOUTUBE_API_KEY = saved
  }
})

test('the own-channel path needs the whole title, not a word inside an upload title (Nov 24, 2026: Mediæval Bæbes)', async () => {
  const { channelCandidates } = await import('./song.ts')
  const aliases = aliasKeysOf(['Mediæval Bæbes', 'Mediaeval Baebes'])
  const uploads = [
    { videoId: 'lllllllllll', title: 'MediaevalBaebes is live' },
    { videoId: 'sssssssssss', title: 'Mediaeval Baebes - Salva Nos (Official Video)' },
    { videoId: 'ddddddddddd', title: 'Deliverance tour diary' },
  ]
  const found = channelCandidates(uploads, ['Live', 'Salva Nos'], 'Mediæval Bæbes', aliases)
  assert.deepEqual(
    found.map((entry) => [entry.videoId, entry.songTitle]),
    [['sssssssssss', 'Salva Nos']],
  )
})

test('a livestream recording is never the song, however it is titled; a premiered music video is', async () => {
  const { isBroadcast } = await import('./song.ts')
  assert.equal(isBroadcast({ streamed: true, seconds: 2 * 3600 }), true)
  assert.equal(isBroadcast({ streamed: true, seconds: 4 * 60 }), false, 'a Premiere keeps live details too')
  assert.equal(isBroadcast({ streamed: false, seconds: 25 * 60 }), false, 'a long track is still a song')
  assert.equal(isBroadcast(undefined), false)
  const live = base({ videoId: 'lllllllllll', uploadTitle: 'Mipso - Edges Run (Official Video)', songTitle: 'Edges Run', broadcast: true })
  const real = base({ videoId: 'rrrrrrrrrrr', uploadTitle: 'Mipso - Edges Run (Official Audio)', songTitle: 'Edges Run', uploader: 'Mipso' })
  assert.equal(chooseSong([live], ctx), null)
  assert.equal(chooseSong([live, real], ctx)?.videoId, 'rrrrrrrrrrr')
})

test('a catalogue title is matched whole: no date fragments, no collaborator left over (Nov 24, 2026)', async () => {
  const { channelCandidates } = await import('./song.ts')
  const cheese = channelCandidates(
    [{ videoId: 'lllllllllll', title: 'The String Cheese Incident - "Lightning Sky" - Charlottesville, VA - 6/20/26' }],
    ['2016/07/20 | Big Sky Brewing Company | Missoula, MT', 'Lightning Sky'],
    'The String Cheese Incident',
    aliasKeysOf(['The String Cheese Incident']),
  )
  assert.deepEqual(cheese.map((entry) => entry.songTitle), ['Lightning Sky'])
  const washburn = channelCandidates(
    [{ videoId: 'fffffffffff', title: '"Four Seasons" - Abigail Washburn & Wu Fei' }],
    ['Wu Fei & Abigail Washburn', 'Four Seasons'],
    'Abigail Washburn',
    aliasKeysOf(['Abigail Washburn']),
  )
  assert.deepEqual(washburn.map((entry) => entry.songTitle), ['Four Seasons'])
})

test("a catalogue title carrying the artist's name is not matched on the channel path", async () => {
  const { channelCandidates } = await import('./song.ts')
  const found = channelCandidates(
    [{ videoId: 'wwwwwwwwwww', title: 'Wu Fei & Abigail Washburn :: Water is Wide / Wusuli Boat Song (Live at Old Town School)' }],
    ['Wu Fei & Abigail Washburn'],
    'Abigail Washburn',
    aliasKeysOf(['Abigail Washburn']),
  )
  assert.deepEqual(found, [])
})

test("a catalogue note the video doesn't carry is not shown (Slowdive, Nov 25 2026)", () => {
  const video = base({
    videoId: 'iiiiiiiiiii',
    uploadTitle: 'Slowdive - kisses (Official Video)',
    songTitle: 'kisses (remixes)',
    release: 'kisses (remixes)',
    uploader: 'SlowdiveVEVO',
  })
  const song = chooseSong([video], { name: 'Slowdive', aliases: aliasKeysOf(['Slowdive']), knownFor: 'Souvlaki', labels: [] })
  assert.equal(song?.title, 'kisses')
})

test('a remix the video plays is named in the title (dead prez, Nov 26 2026)', () => {
  const video = base({
    videoId: 'jjjjjjjjjjj',
    uploadTitle: 'Hell Yeah (Pimp the System) (Remix)',
    songTitle: 'Hell Yeah (Pimp The System)',
    release: "Turn Off The Radio: The Mixtape Vol. 2: Get Free Or Die Tryin'",
    uploader: 'dead prez - Topic',
  })
  const song = chooseSong([video], { name: 'dead prez', aliases: aliasKeysOf(['dead prez']), knownFor: "Let's Get Free", labels: [] })
  assert.equal(song?.title, 'Hell Yeah (Pimp The System) (Remix)')
})

test('more from this artist: every song that passes, one video per song, the pick song first (Nov 28 2026)', () => {
  const official = base({ videoId: 'aaaaaaaaaa1', uploadTitle: 'Mipso - Edges Run (Official Video)', songTitle: 'Edges Run' })
  const sameSongAudio = base({ videoId: 'aaaaaaaaaa2', uploadTitle: 'Edges Run', songTitle: 'Edges Run', uploader: 'Mipso - Topic' })
  const liveTake = base({ videoId: 'aaaaaaaaaa3', uploadTitle: 'Mipso - Edges Run (Live)', songTitle: 'Edges Run (Live)', uploader: 'Mipso - Topic' })
  const second = base({ videoId: 'aaaaaaaaaa4', uploadTitle: 'Coming Down the Mountain', songTitle: 'Coming Down the Mountain', uploader: 'Rounder' })
  const fan = base({ videoId: 'aaaaaaaaaa5', uploadTitle: 'Mipso - Bad Penny', songTitle: 'Bad Penny', uploader: 'Norbert Tebarts' })
  const songs = rankSongs([fan, second, liveTake, sameSongAudio, official], ctx)
  assert.deepEqual(
    songs.map((song) => song.videoId),
    ['aaaaaaaaaa1', 'aaaaaaaaaa4'],
  )
  assert.equal(chooseSong([fan, second, liveTake, sameSongAudio, official], ctx)?.videoId, songs[0].videoId)
})

test('a record title on the channel path: never a track of it, never the whole record (Nov 28 2026)', async () => {
  const { channelCandidates, rankSongs } = await import('./song.ts')
  const aliases = aliasKeysOf(['Blue Sky Black Death'])
  const records = new Set(['Noir'])
  // "Starry" is the song; "NOIR" is the album it comes from.
  const starry = channelCandidates(
    [{ videoId: 'sssssssssss', title: 'Blue Sky Black Death - Starry -NOIR- OFFICIAL HQ' }],
    ['Noir'],
    'Blue Sky Black Death',
    aliases,
    records,
  )
  assert.deepEqual(starry, [])
  // The title track, with nothing else named beside it, still passes — and is known to be a record's title.
  const titleTrack = channelCandidates(
    [{ videoId: 'nnnnnnnnnnn', title: 'Blue Sky Black Death - Noir (Official Audio)' }],
    ['Noir'],
    'Blue Sky Black Death',
    aliases,
    records,
  )
  assert.deepEqual(titleTrack.map((entry) => [entry.songTitle, entry.record]), [['Noir', true]])
  // A version note beside a record title is not another song.
  const live = channelCandidates(
    [{ videoId: 'lllllllllll', title: 'Blue Sky Black Death - Noir (Live at Neumos)' }],
    ['Noir'],
    'Blue Sky Black Death',
    aliases,
    records,
  )
  assert.equal(live.length, 1)
  // Matched on a record's title and longer than any song: the whole EP (Yves Tumor).
  const ctxTumor = { name: 'Yves Tumor', aliases: aliasKeysOf(['Yves Tumor']), knownFor: 'Jackie', labels: [] }
  const ep = base({ videoId: 'eeeeeeeeeee', uploadTitle: 'The Asymptotical World EP (Official Audio)', songTitle: 'The Asymptotical World EP', source: 'channel', uploader: 'Yves Tumor', record: true, seconds: 17 * 60 })
  const song = base({ videoId: 'jjjjjjjjjjj', uploadTitle: 'Yves Tumor - Jackie (Official Video)', songTitle: 'Jackie', source: 'channel', uploader: 'Yves Tumor', seconds: 4 * 60 })
  assert.deepEqual(rankSongs([ep, song], ctxTumor).map((entry) => entry.videoId), ['jjjjjjjjjjj'])
})

test("an untrusted channel's official video plays only when it names the artist (review, Nov 28 2026)", async () => {
  const { uploadNamesArtist } = await import('./song.ts')
  const strangers = base({ videoId: 'ooooooooooo', uploadTitle: 'Other Band - Edges Run (Official Video)', songTitle: 'Edges Run', uploader: 'Some Channel' })
  const named = base({ videoId: 'nnnnnnnnnnn', uploadTitle: 'Mipso - Edges Run (Official Video)', songTitle: 'Edges Run', uploader: 'Some Channel' })
  assert.deepEqual(rankSongs([strangers], ctx), [])
  assert.equal(rankSongs([strangers, named], ctx)[0]?.videoId, 'nnnnnnnnnnn')
  // Short names only as a whole word.
  assert.equal(uploadNamesArtist('Mew - "Special" Live from Copenhagen', 'Mew', aliasKeysOf(['Mew'])), true)
  assert.equal(uploadNamesArtist('Mewtwo Theme (Official Video)', 'Mew', aliasKeysOf(['Mew'])), false)
})

test('a song titled like a length is still a song (Global Communication "4:02", Nov 28 2026)', () => {
  const four = base({ videoId: 'fffffffffff', uploadTitle: '4:02', songTitle: '4:02', uploader: 'Global Communication - Topic' })
  const seven = base({ videoId: 'sssssssssss', uploadTitle: '7:39', songTitle: '7:39', uploader: 'Global Communication - Topic' })
  const gc = { name: 'Global Communication', aliases: aliasKeysOf(['Global Communication']), knownFor: '4:02', labels: [] }
  assert.deepEqual(rankSongs([four, seven], gc).map((song) => song.videoId), ['fffffffffff', 'sssssssssss'])
})

test("an artist's own group's Topic audio plays only with the group's key (Joe Henderson, Dec 8 2026)", () => {
  const urge = base({ videoId: 'hhhhhhhhhhh', uploadTitle: 'Inner Urge', songTitle: 'Inner Urge', release: 'Inner Urge', uploader: 'Joe Henderson Quintet - Topic' })
  const joe = { name: 'Joe Henderson', aliases: aliasKeysOf(['Joe Henderson']), knownFor: 'Inner Urge', labels: [] }
  assert.deepEqual(rankSongs([urge], joe), [])
  assert.deepEqual(
    rankSongs([urge], { ...joe, ensembles: new Set(['joehendersonquintet']) }).map((song) => song.videoId),
    ['hhhhhhhhhhh'],
  )
})

test('the songs that play ONLY through the own-group rule are named for the hand-check', async () => {
  const { groupChannelsOf } = await import('./song.ts')
  const joe = { name: 'Joe Henderson', aliases: aliasKeysOf(['Joe Henderson']), knownFor: 'Inner Urge', labels: ['Blue Note'], ensembles: new Set(['joehendersonquintet']) }
  const songs = [
    { videoId: 'a', title: 'Inner Urge', uploadTitle: 'Inner Urge', kind: 'audio' as const, source: 'discogs' as const, uploader: 'Joe Henderson Quintet - Topic' },
    { videoId: 'b', title: 'Isotope', uploadTitle: 'Isotope', kind: 'audio' as const, source: 'discogs' as const, uploader: 'Joe Henderson - Topic' },
    { videoId: 'c', title: 'Black', uploadTitle: 'Black', kind: 'audio' as const, source: 'discogs' as const, uploader: 'Blue Note' },
  ]
  assert.deepEqual(groupChannelsOf(songs, joe), ['Joe Henderson Quintet - Topic'])
  assert.deepEqual(groupChannelsOf(songs, { ...joe, ensembles: new Set<string>() }), [])
})
