/**
 * An artist's OWN groups for the Topic-channel rule (owner go, Dec 8
 * 2026): Joe Henderson's Blue Note records play on YouTube from "Joe
 * Henderson Quintet - Topic", which the name rule never trusted. A group
 * counts only when MusicBrainz or Discogs says the artist belongs to it
 * AND it is named after them — a sideman band (McCoy Tyner Quartet) or
 * a tribute act named after them (no membership) never does.
 *   node --import ./scripts/test/resolve-ts.mjs --test lib/discover/ownEnsembles.test.ts
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mbBandNames, ownEnsembleKeys } from './ownEnsembles.ts'

const henderson = ['Joe Henderson']

test("the artist's own named groups count; sideman bands do not", () => {
  const keys = ownEnsembleKeys(
    [
      'The Joe Henderson Quintet',
      'Joe Henderson Double Rainbow Brazil Quintet',
      'McCoy Tyner Quartet',
      'Blood, Sweat & Tears',
      'Echoes of an Era',
    ],
    henderson,
  )
  assert.ok(keys.has('joehendersonquintet'))
  assert.ok(keys.has('thejoehendersonquintet'))
  assert.ok(keys.has('joehendersondoublerainbowbrazilquintet'))
  assert.ok(!keys.has('mccoytynerquartet'))
  assert.ok(!keys.has('bloodsweattears'))
  assert.ok(!keys.has('echoesofanera'))
})

test('the name must sit in the group name as whole words', () => {
  assert.equal(ownEnsembleKeys(['Hours Band'], ['Ours']).size, 0)
  assert.ok(ownEnsembleKeys(['Ours Trio'], ['Ours']).has('ourstrio'))
})

test("a group that is only the artist's own name adds nothing", () => {
  assert.equal(ownEnsembleKeys(['Joe Henderson', 'The Joe Henderson'], henderson).size, 0)
})

test('"and", "&" and accents do not hide the name', () => {
  const keys = ownEnsembleKeys(['Mimi & Richard Farina Band'], ['Mimi and Richard Fariña'])
  assert.ok(keys.has('mimirichardfarinaband'))
})

test('Discogs disambiguation numbers are not part of the name', () => {
  assert.ok(ownEnsembleKeys(['Joe Henderson Trio (2)'], henderson).has('joehendersontrio'))
})

test('an empty or missing name trusts nothing', () => {
  assert.equal(ownEnsembleKeys(['Joe Henderson Quintet'], ['']).size, 0)
  assert.equal(ownEnsembleKeys([''], henderson).size, 0)
})

test('MusicBrainz: only groups the artist is a member OF', () => {
  const names = mbBandNames([
    { type: 'member of band', direction: 'forward', artist: { name: 'The Joe Henderson Quintet' } },
    { type: 'member of band', direction: 'backward', artist: { name: 'Some Member' } },
    { type: 'named after artist', direction: 'backward', artist: { name: 'Ode For Joe' } },
    { type: 'discogs', url: { resource: 'https://www.discogs.com/artist/10079' } },
  ])
  assert.deepEqual(names, ['The Joe Henderson Quintet'])
})

test('a group named for the artist AND someone else is not theirs alone (review, Dec 8 2026)', () => {
  assert.equal(ownEnsembleKeys(['Daryl Hall & John Oates'], ['Daryl Hall']).size, 0)
  assert.equal(ownEnsembleKeys(['Joe Henderson With Wynton Kelly Trio'], henderson).size, 0)
  assert.equal(ownEnsembleKeys(['Wynton Kelly Featuring Joe Henderson'], henderson).size, 0)
})

test('"and His Orchestra" is still the artist\'s own band', () => {
  assert.ok(ownEnsembleKeys(['Duke Ellington and His Orchestra'], ['Duke Ellington']).has('dukeellingtonandhisorchestra'))
  assert.ok(ownEnsembleKeys(['Pérez Prado y Su Orquesta'], ['Pérez Prado']).has('perezpradoysuorquesta'))
})

test('a short one-word name is too weak to name a group by (review, Dec 8 2026)', () => {
  // A one-word alias like "Joe" must not let a sideman band in.
  assert.equal(ownEnsembleKeys(['Joe Farrell Quartet'], ['Joe Henderson', 'Joe']).size, 0)
  assert.equal(ownEnsembleKeys(['Mew Trio'], ['Mew']).size, 0)
  assert.ok(ownEnsembleKeys(['Hiromi Trio Project'], ['Hiromi']).has('hiromitrioproject'))
})
