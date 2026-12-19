import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KNOWN_SITES, knownSiteKey, knownSiteName } from './knownSites'

/** A label on a line of the plain summary: nothing a mail program could take for an address. */
const PLAIN_KEY = /^[a-z][a-z0-9_]*$/
/** A name in the visual version: plain words, with no dot, slash, colon or at-sign in them. */
const PLAIN_NAME = /^[A-Za-z0-9][A-Za-z0-9 ()'&-]*$/
/** Addresses anyone can put a site under: naming one of these would name a stranger's site. */
const ANYONES_ADDRESSES = [
  'netlify.app',
  'github.io',
  'blogspot.com',
  'wordpress.com',
  'web.app',
  'pages.dev',
  'vercel.app',
  'herokuapp.com',
  'weebly.com',
  'wixsite.com',
]

test('a well-known site is known by a plain label, whichever of its addresses sent the visit', () => {
  assert.equal(knownSiteKey('www.google.com'), 'google')
  assert.equal(knownSiteKey('google.com'), 'google')
  assert.equal(knownSiteKey('duckduckgo.com'), 'duckduckgo')
  assert.equal(knownSiteKey('www.bing.com'), 'bing')
  assert.equal(knownSiteKey('l.instagram.com'), 'instagram')
  assert.equal(knownSiteKey('t.co'), 'x_twitter')
  assert.equal(knownSiteKey('en.wikipedia.org'), 'wikipedia')
  assert.equal(knownSiteKey('some-artist.bandcamp.com'), 'bandcamp')
  assert.equal(knownSiteKey('musicbrainz.org'), 'musicbrainz')
})

test("Google's country addresses are Google too", () => {
  for (const host of [
    'www.google.co.uk',
    'google.de',
    'www.google.com.br',
    'images.google.fr',
    'www.google.cat',
  ]) {
    assert.equal(knownSiteKey(host), 'google', host)
  }
})

test('"google" in front of a country ending is not Google unless Google says so', () => {
  // Anyone can register a name under com.de or co.nl; the others are not Google's addresses.
  for (const host of [
    'google.com.de',
    'google.co.nl',
    'x.google.co.no',
    'google.co.de',
    'google.kp',
    'google.zz',
  ]) {
    assert.equal(knownSiteKey(host), null, host)
  }
})

test("a platform's pages count as the platform", () => {
  // Anyone can open a page under these, but the page is the platform's, and the label
  // says only which platform. No name is printed, so a junk site gains nothing by claiming one.
  assert.equal(knownSiteKey('someone.substack.com'), 'substack')
  assert.equal(knownSiteKey('a-blog.tumblr.com'), 'tumblr')
  assert.equal(knownSiteKey('some-artist.bandcamp.com'), 'bandcamp')
})

test('an address written out in full, with its closing dot, is the same address', () => {
  assert.equal(knownSiteKey('www.google.com.'), 'google')
  assert.equal(knownSiteKey('google.com..'), null)
})

test('a letter that only looks like a plain one never makes a known site', () => {
  // The Kelvin sign becomes a plain k in lower case; a full-width g stays what it is.
  assert.equal(knownSiteKey('\u212Aagi.com'), null)
  assert.equal(knownSiteKey('\uFF47oogle.com'), null)
  assert.equal(knownSiteKey('goo\u0131gle.com'), null)
})

test('the closest match wins: Gmail and Gemini live under Google, and are not Google', () => {
  assert.equal(knownSiteKey('mail.google.com'), 'gmail')
  assert.equal(knownSiteKey('gemini.google.com'), 'gemini')
  assert.equal(knownSiteKey('mail.yahoo.com'), 'yahoo_mail')
  assert.equal(knownSiteKey('search.yahoo.com'), 'yahoo')
})

test('a phone app that sent a visit is known by the name it gives itself', () => {
  assert.equal(knownSiteKey('com.google.android.gm'), 'gmail')
  assert.equal(knownSiteKey('com.google.android.googlequicksearchbox'), 'google')
  assert.equal(knownSiteKey('org.telegram.messenger'), 'telegram')
})

test("Ear Clef's own addresses are known", () => {
  assert.equal(knownSiteKey('earclef.com'), 'ear_clef')
  assert.equal(knownSiteKey('www.earclef.com'), 'ear_clef')
  assert.equal(knownSiteKey('earclef.netlify.app'), 'ear_clef')
})

test('capital letters make no difference', () => {
  assert.equal(knownSiteKey('WWW.Google.COM'), 'google')
  assert.equal(knownSiteKey('Com.Google.Android.GM'), 'gmail')
})

test('a site that only looks like a known one is not known', () => {
  for (const host of [
    'junk-site.example',
    'google.com.evil.example',
    'notgoogle.com',
    'evil-google.com',
    'google.com-sign-in.example',
    'bandcamp.com.junk.example',
    'xn--ggle-0nda.com',
    'googlee.com',
    'google.community',
    'a.b.google.co.uk.example',
    'someone-else.netlify.app',
    'netlify.app',
    'com.google.android.gm.evil.example',
  ]) {
    assert.equal(knownSiteKey(host), null, host)
  }
})

test('anything that is not a plain host name is not known', () => {
  for (const host of [
    '',
    ' ',
    'google.com/evil',
    'http://google.com',
    'google.com:8080',
    'google.com evil.example',
    'google.com\nevil.example',
    '.google.com',
    'constructor',
    'toString',
    '__proto__',
  ]) {
    assert.equal(knownSiteKey(host), null, JSON.stringify(host))
  }
})

test('every label is plain and used once', () => {
  const keys = KNOWN_SITES.map((site) => site.key)
  for (const key of keys) assert.match(key, PLAIN_KEY)
  assert.equal(new Set(keys).size, keys.length)
})

test('no label could be mistaken for another line of the summary', () => {
  const taken = [
    'direct_or_unknown',
    'none',
    'other_known_sites',
    'unlisted_sites',
    'unlisted_sites_visits',
    'visits_not_sorted_by_site',
    'unnamed_site',
    'other_countries',
    'unknown',
    'unreadable_name',
    'other',
  ]
  for (const site of KNOWN_SITES) assert.ok(!taken.includes(site.key), site.key)
})

test('every name is plain words: nothing in it can turn into a link', () => {
  const names = KNOWN_SITES.map((site) => site.name)
  for (const name of names) assert.match(name, PLAIN_NAME)
  assert.equal(new Set(names).size, names.length)
})

test('a label gives its name, and nothing else does', () => {
  assert.equal(knownSiteName('google'), 'Google')
  assert.equal(knownSiteName('x_twitter'), 'X (Twitter)')
  assert.equal(knownSiteName('junk-site.example'), null)
  assert.equal(knownSiteName('constructor'), null)
  assert.equal(knownSiteName(''), null)
})

test('every address on the list is a plain lower-case host name, listed once', () => {
  const HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/
  const all = KNOWN_SITES.flatMap((site) => [...(site.domains ?? []), ...(site.hosts ?? [])])
  for (const address of all) assert.match(address, HOST)
  assert.equal(new Set(all).size, all.length)
  // Every address on the list finds its own site.
  for (const site of KNOWN_SITES) {
    for (const address of [...(site.domains ?? []), ...(site.hosts ?? [])]) {
      assert.equal(knownSiteKey(address), site.key, address)
    }
  }
})

test('no address that anyone can put a site of their own under is on the list as a whole', () => {
  const domains = KNOWN_SITES.flatMap((site) => site.domains ?? [])
  for (const shared of ANYONES_ADDRESSES) assert.ok(!domains.includes(shared), shared)
})
