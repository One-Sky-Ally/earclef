import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderReport } from './layout'
import { REPORT_SECTIONS, type WeeklyReport } from './summary'
import { SECTION_NAMES, renderVisual } from './visual'
import {
  busyReport,
  counterOnlyReport,
  downReport,
  junkReport,
  quietReport,
  sampleReport,
} from './visualFixture'
import { BAR_FULL_PERCENT, PLOT_HEIGHT, barPercent, columnHeight } from './visualScale'

const unescaped = (html: string): string =>
  html
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')

/** What a reader sees: the words, in order, without the markup or the invisible breaks. */
const visible = (html: string): string =>
  unescaped(html.replace(/<[^>]+>/g, ' ').replace(/&zwnj;/g, ''))
    .replace(/\s+/g, ' ')
    .trim()

const drawn = (report: WeeklyReport): string => renderVisual(report, renderReport(report).text)

/** The plain layout as the email carries it, read back out. */
const plainBlock = (html: string): string => {
  const match = /<pre[^>]*>([\s\S]*?)<\/pre>/.exec(html)
  assert.ok(match, 'the email has a plain-text block')
  return unescaped(match[1])
}

const EVERY_WEEK = [sampleReport, downReport, quietReport, busyReport, counterOnlyReport, junkReport]

/** Anything a mail program or a security tool could take for a web address. */
const LOOKS_LIKE_AN_ADDRESS = /[a-z0-9-]+\.[a-z]{2,}|:\/\/|www\./i
/** No site left unnamed, and no visit Cloudflare listed under no site. */
const ALL_NAMED = { unlisted: { visits: 0, sites: 0 }, unsorted: 0 }

test('the plain layout is in the email whole and unchanged', () => {
  for (const report of EVERY_WEEK.map((build) => build())) {
    const { text } = renderReport(report)
    assert.equal(plainBlock(renderVisual(report, text)), text)
  }
})

test('the headline figures lead, each with how it moved since the week before', () => {
  const seen = visible(drawn(sampleReport()))
  assert.ok(seen.includes('Plays 49 ▼ 11 · 60 the week before'), seen.slice(0, 600))
  assert.ok(seen.includes('Saves 1 No change · 1 the week before'))
  assert.ok(seen.includes('Shares 1 ▲ 1 · 0 the week before'))
  assert.ok(seen.includes('New accounts 1 ▲ 1 · 0 the week before'))
  // No summary was stored for the week before, so there is nothing to compare with.
  assert.ok(seen.includes('Visits 19 No figure for the week before'))
  assert.ok(seen.includes('Page views 57 No figure for the week before'))
})

test('the week is named at the top', () => {
  const seen = visible(drawn(sampleReport()))
  assert.ok(seen.startsWith('Ear Clef Weekly summary Nov 23 – Nov 29, 2026'), seen.slice(0, 120))
})

test('a figure that could not be read says so, and is never drawn as zero', () => {
  const html = drawn(downReport())
  const seen = visible(html)
  for (const label of ['Visits', 'Page views', 'Plays', 'Saves', 'Shares', 'New accounts']) {
    assert.ok(seen.includes(`${label} not available`), label)
  }
  assert.ok(seen.includes('Visits and page views by day not available'))
  assert.ok(seen.includes('Plays by day not available'))
  assert.ok(seen.includes('Visits by country not available'))
  assert.ok(seen.includes('Visits by sending site not available'))
  assert.ok(!/\bMon 23\b/.test(seen), 'no chart is drawn without figures')
})

test('each day of the week has its columns, as tall as its share of the busiest day', () => {
  const html = drawn(sampleReport())
  const seen = visible(html)
  for (const day of ['Mon 23', 'Tue 24', 'Wed 25', 'Thu 26', 'Fri 27', 'Sat 28', 'Sun 29']) {
    assert.ok(seen.includes(day), day)
  }
  // Tuesday: 40 page views (the most) and 11 visits, on one shared scale.
  assert.ok(html.includes(`height:${PLOT_HEIGHT}px`))
  assert.ok(html.includes(`height:${columnHeight(11, 40)}px`))
  assert.ok(html.includes(`height:${columnHeight(14, 40)}px`))
})

test('the two series in one chart are named beside it', () => {
  const seen = visible(drawn(sampleReport()))
  assert.ok(seen.includes('Visits and page views by day Visits Page views'))
})

test('every section is listed under a plain name, in the same order every week', () => {
  for (const { key } of REPORT_SECTIONS) assert.ok(SECTION_NAMES[key], key)
  const seen = visible(drawn(quietReport()))
  const places = REPORT_SECTIONS.map(({ key }) => seen.indexOf(` ${SECTION_NAMES[key]} `))
  assert.ok(places.every((place) => place > 0), 'every section is there')
  assert.deepEqual([...places].sort((a, b) => a - b), places)
})

test('a section shows its page views, plays, saves and shares', () => {
  const seen = visible(drawn(sampleReport()))
  assert.ok(seen.includes('Where on the site Page views Plays Saves Shares'))
  assert.ok(seen.includes('Home and globe 30 35 0 0'))
  assert.ok(seen.includes('Artists list 4 3 1 0'))
  assert.ok(seen.includes('My page 3 0 0 1'))
})

test('countries carry their flag and full name, most visits first', () => {
  const html = drawn(sampleReport())
  const seen = visible(html)
  assert.ok(seen.includes('🇺🇸 United States 15 🇬🇧 United Kingdom 4'), seen)
  assert.ok(html.includes(`width:${BAR_FULL_PERCENT}%`))
  assert.ok(html.includes(`width:${barPercent(4, 15)}%`))
})

test('known sending sites are listed by plain name, with direct arrivals named plainly', () => {
  const seen = visible(drawn(sampleReport()))
  assert.ok(seen.includes('Visits by sending site Direct or unknown 14 Google 5'), seen)
})

test('no name in a drawn list can turn into a link, whichever list it is in', () => {
  const report = sampleReport()
  const dotted: WeeklyReport = {
    ...report,
    countries: { rows: [{ name: 'Evil.example', visits: 2 }], rest: 0 },
  }
  const html = renderVisual(dotted, 'plain\n')
  assert.ok(html.includes('Evil&zwnj;.example'))
  assert.ok(!html.includes('Evil.example'))
})

test('the sending sites say that only known sites are named', () => {
  const rule = 'Only sites on Ear Clef\'s list of well-known sites are named'
  assert.ok(visible(drawn(sampleReport())).includes(rule))
  assert.ok(visible(drawn(junkReport())).includes(rule))
  assert.ok(!visible(drawn(quietReport())).includes(rule))
  assert.ok(!visible(drawn(downReport())).includes(rule))
})

test('a site that is not on the known list is counted in both halves and named in neither', () => {
  const html = drawn(junkReport())
  for (const name of ['junk-site', 'another-junk', 'third', 'example']) {
    assert.ok(!html.toLowerCase().includes(name), name)
  }
  const seen = visible(html)
  assert.ok(seen.includes('Visits by sending site Direct or unknown 5 Google 2'), seen)
  assert.ok(seen.includes('⚠ Unlisted sites, possibly junk: 12 visits from 3 sites'), seen)
  assert.ok(plainBlock(html).includes('\nunlisted_sites_visits: 12\nunlisted_sites: 3\n'))
})

test('the count of unlisted sites is there every week, and flagged only when there are any', () => {
  const none = visible(drawn(sampleReport()))
  assert.ok(none.includes('Unlisted sites, possibly junk: 0 visits'), none)
  assert.ok(!none.includes('⚠'))
  const one: WeeklyReport = {
    ...sampleReport(),
    sites: { rows: [], rest: 0, unlisted: { visits: 1, sites: 1 }, unsorted: 0 },
  }
  assert.ok(visible(drawn(one)).includes('⚠ Unlisted sites, possibly junk: 1 visit from 1 site'))
  assert.ok(!visible(drawn(one)).includes('No visits this week'))
  // The busy week has more visits than its listed sites account for, so the count is a floor.
  assert.ok(
    visible(drawn(busyReport())).includes(
      'Unlisted sites, possibly junk: at least 42.1K visits from at least 2 sites',
    ),
  )
})

test('visits Cloudflare listed under no site are shown apart, only when there are any', () => {
  for (const build of [sampleReport, junkReport, quietReport, downReport]) {
    assert.ok(!visible(drawn(build())).includes('Not sorted by site'), build.name)
  }
  const flooded: WeeklyReport = {
    ...sampleReport(),
    sites: {
      rows: [{ name: 'google', visits: 300 }],
      rest: 0,
      unlisted: { visits: 499, sites: 499 },
      unsorted: 1201,
    },
  }
  const seen = visible(drawn(flooded))
  assert.ok(seen.includes('⚠ Unlisted sites, possibly junk: at least 499 visits from at least 499 sites'), seen)
  assert.ok(seen.includes('Not sorted by site: 1,201 visits'), seen)
  const onlyUnsorted: WeeklyReport = {
    ...sampleReport(),
    sites: { rows: [], rest: 0, unlisted: { visits: 0, sites: 0 }, unsorted: 7 },
  }
  assert.ok(visible(drawn(onlyUnsorted)).includes('Not sorted by site: 7 visits'))
  assert.ok(!visible(drawn(onlyUnsorted)).includes('No visits this week'))
})

test('nothing in the email reads like a web address, whichever week it is', () => {
  for (const build of EVERY_WEEK) {
    const report = build()
    const { subject, text } = renderReport(report)
    const html = renderVisual(report, text)
    // The markup itself as well as what is seen: a security tool reads all of it.
    for (const written of [subject, text, html, visible(html)]) {
      assert.equal(LOOKS_LIKE_AN_ADDRESS.exec(written)?.[0], undefined, build.name)
    }
  }
})

test('what a long list leaves out is summed on its own line, only when there is something', () => {
  const short = visible(drawn(sampleReport()))
  assert.ok(!short.includes('Other countries'))
  assert.ok(!short.includes('Other known sites'))
  const long = visible(drawn(busyReport()))
  assert.ok(long.includes('Other countries 142K'), long)
  // The two least busy of twelve known sites: 10,000 and 8,000 visits.
  assert.ok(long.includes('Other known sites 18K'), long)
  assert.ok(long.includes('Not sorted by site: 82K visits'), long)
})

test('a week with no visits still shows every part', () => {
  const seen = visible(drawn(quietReport()))
  assert.ok(seen.includes('Visits 0 ▼ 19 · 19 the week before'))
  assert.ok(seen.includes('Visits by country No visits this week'))
  assert.ok(seen.includes('Visits by sending site No visits this week'))
  assert.ok(seen.includes('Mon 23'))
})

test('a source that was not read plainly is flagged above the figures', () => {
  const flagged = visible(drawn(busyReport()))
  assert.ok(flagged.includes('⚠'))
  assert.ok(flagged.includes('partly an estimate'))
  assert.ok(flagged.indexOf('partly an estimate') < flagged.indexOf('Visits and page views by day'))
  assert.ok(visible(drawn(downReport())).includes('Cloudflare did not answer'))
  assert.ok(!visible(drawn(sampleReport())).includes('⚠'))
})

test('a name can never become markup', () => {
  const report = sampleReport()
  const hostile: WeeklyReport = {
    ...report,
    countries: { rows: [{ name: '"><script>alert(1)</script>', visits: 2 }], rest: 0 },
    sites: { rows: [{ name: '<img src=x onerror=alert(1)>', visits: 3 }], rest: 0, ...ALL_NAMED },
  }
  const html = renderVisual(hostile, 'a <b>plain</b> & simple text\n')
  assert.ok(!html.includes('<script'))
  assert.ok(!html.includes('<img'))
  assert.ok(!html.includes('<b>'))
  // A sending site that is not a known label is not printed at all, escaped or otherwise.
  assert.ok(!visible(html).includes('onerror'))
  assert.ok(visible(html).includes('A site not on the list 3'))
  assert.equal(plainBlock(html), 'a <b>plain</b> & simple text\n')
})

test('the email loads nothing and links nowhere', () => {
  for (const report of [sampleReport(), busyReport(), junkReport()]) {
    const html = drawn(report)
    for (const banned of ['<img', '<script', '<link', '<style', '<iframe', '<a ', 'src=', 'href=', 'url(', '://']) {
      assert.ok(!html.includes(banned), banned)
    }
  }
})

test('even a very busy week stays under the size Gmail shows whole', () => {
  // Gmail cuts a message off at about 102 KB.
  assert.ok(Buffer.byteLength(drawn(busyReport()), 'utf8') < 60_000)
})

/**
 * Walks the tables: every tag that opens closes, and within a table
 * every row is as many cells wide as the others (a cell that spans
 * several counts for each) — a row one cell short is how a table falls
 * apart in a mail program.
 */
function tableFaults(html: string): string[] {
  const faults: string[] = []
  for (const tag of ['table', 'tr', 'td', 'div', 'span', 'pre']) {
    const opened = html.match(new RegExp(`<${tag}\\b`, 'g'))?.length ?? 0
    const closed = html.match(new RegExp(`</${tag}>`, 'g'))?.length ?? 0
    if (opened !== closed) faults.push(`${opened} <${tag}> opened, ${closed} closed`)
  }
  const open: { rows: number[]; cells: number }[] = []
  for (const [, closing, name, attrs] of html.matchAll(/<(\/?)(table|tr|td)\b([^>]*)>/g)) {
    const current = open[open.length - 1]
    if (name === 'table' && !closing) open.push({ rows: [], cells: 0 })
    else if (!current) faults.push(`<${closing}${name}> outside any table`)
    else if (name === 'td' && !closing) current.cells += Number(/colspan="(\d+)"/.exec(attrs)?.[1] ?? 1)
    else if (name === 'tr' && closing) {
      current.rows.push(current.cells)
      current.cells = 0
    } else if (name === 'table' && closing) {
      if (new Set(current.rows).size > 1) faults.push(`rows of ${current.rows.join(', ')} cells`)
      open.pop()
    }
  }
  return faults
}

test('every table in the email is whole: tags closed, rows the same width', () => {
  for (const build of EVERY_WEEK) assert.deepEqual(tableFaults(drawn(build())), [], build.name)
  const report = sampleReport()
  const restOnly: WeeklyReport = { ...report, countries: { rows: [], rest: 19 } }
  assert.deepEqual(tableFaults(drawn(restOnly)), [])
})

test('a name that is also a word built into the language is drawn as the name it is', () => {
  // "constructor" is a possible host name, and one every JavaScript object answers to.
  const report = sampleReport()
  const builtIn: WeeklyReport = {
    ...report,
    countries: { rows: [{ name: 'constructor', visits: 2 }], rest: 0 },
    sites: { rows: [{ name: 'constructor', visits: 3 }], rest: 0, ...ALL_NAMED },
  }
  const seen = visible(drawn(builtIn))
  assert.ok(seen.includes('Visits by country constructor 2'), seen)
  // As a sending site it is no known label, so it is not printed.
  assert.ok(seen.includes('Visits by sending site A site not on the list 3'), seen)
})

test('visits that no named row accounts for are still shown, never "no visits"', () => {
  // Estimated weeks can round every country to nothing while the days still count visits.
  const report = sampleReport()
  const restOnly: WeeklyReport = {
    ...report,
    countries: { rows: [], rest: 19 },
    sites: { rows: [], rest: 19, ...ALL_NAMED },
  }
  const seen = visible(drawn(restOnly))
  assert.ok(seen.includes('Visits by country Other countries 19'), seen)
  assert.ok(seen.includes('Visits by sending site Other known sites 19'), seen)
  assert.ok(!seen.includes('No visits this week'))
})

test('when only the visit figures are missing, the rest is still drawn', () => {
  const seen = visible(drawn(counterOnlyReport()))
  // A figure with nothing read this week is not compared, whatever last week said.
  assert.ok(seen.includes('Visits not available Page views not available Plays 10 ▲ 10 · 0 the week before'), seen)
  assert.ok(seen.includes('Visits and page views by day not available'))
  assert.ok(seen.includes('Plays by day 10 Mon 23'), seen)
  assert.ok(seen.includes('Home and globe – 3 0 0'))
  assert.ok(seen.includes('My page – 0 0 1'))
  assert.ok(seen.includes('– not available'))
  assert.ok(!visible(drawn(sampleReport())).includes('– not available'))
})

test('with long figures only the tallest column of each series carries its own', () => {
  const html = drawn(busyReport())
  const chart = visible(html.slice(0, html.indexOf('Plays by day')))
  assert.ok(chart.includes('184K'), 'the busiest day of page views')
  assert.ok(chart.includes('59.6K'), 'the busiest day of visits')
  assert.ok(!chart.includes('128K'), 'an ordinary day of page views is not labelled')
  assert.ok(!chart.includes('41K'), 'an ordinary day of visits is not labelled')
})
