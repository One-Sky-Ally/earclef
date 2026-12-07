import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderReport } from './layout'
import { REPORT_SECTIONS, type WeeklyReport } from './summary'
import { SECTION_NAMES, renderVisual } from './visual'
import {
  busyReport,
  counterOnlyReport,
  downReport,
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

const EVERY_WEEK = [sampleReport, downReport, quietReport, busyReport, counterOnlyReport]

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

test('sending sites are listed, with direct arrivals named plainly', () => {
  const seen = visible(drawn(sampleReport()))
  assert.ok(seen.includes('Visits by sending site Direct or unknown 14 example.org 5'))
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

test('the sending sites come with a word of care about names anyone can make up', () => {
  assert.ok(visible(drawn(sampleReport())).includes('which anyone can make up'))
  assert.ok(!visible(drawn(quietReport())).includes('which anyone can make up'))
  assert.ok(!visible(drawn(downReport())).includes('which anyone can make up'))
})

test('a sending site is kept from turning into a link in the drawn list', () => {
  const html = drawn(sampleReport())
  // Mail programs link anything shaped like an address; the name is only what a browser claimed.
  assert.ok(html.includes('example&zwnj;.org'))
  assert.ok(!html.slice(0, html.indexOf('<pre')).includes('example.org'))
  // The plain block keeps the name exactly as the plain summary prints it.
  assert.ok(plainBlock(html).includes('\nexample.org: 5\n'))
})

test('what a long list leaves out is summed on its own line, only when there is something', () => {
  const short = visible(drawn(sampleReport()))
  assert.ok(!short.includes('Other countries'))
  assert.ok(!short.includes('Other sites'))
  const long = visible(drawn(busyReport()))
  assert.ok(long.includes('Other countries 142K'), long)
  assert.ok(long.includes('Other sites 142K'))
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
    referrers: { rows: [{ name: '<img src=x onerror=alert(1)>', visits: 3 }], rest: 0 },
  }
  const html = renderVisual(hostile, 'a <b>plain</b> & simple text\n')
  assert.ok(!html.includes('<script'))
  assert.ok(!html.includes('<img'))
  assert.ok(!html.includes('<b>'))
  assert.ok(visible(html).includes('<img src=x onerror=alert(1)> 3'))
  assert.equal(plainBlock(html), 'a <b>plain</b> & simple text\n')
})

test('the email loads nothing and links nowhere', () => {
  for (const report of [sampleReport(), busyReport()]) {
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
    referrers: { rows: [{ name: 'constructor', visits: 3 }], rest: 0 },
  }
  const seen = visible(drawn(builtIn))
  assert.ok(seen.includes('Visits by country constructor 2'), seen)
  assert.ok(seen.includes('Visits by sending site constructor 3'))
})

test('visits that no named row accounts for are still shown, never "no visits"', () => {
  // Estimated weeks can round every country to nothing while the days still count visits.
  const report = sampleReport()
  const restOnly: WeeklyReport = {
    ...report,
    countries: { rows: [], rest: 19 },
    referrers: { rows: [], rest: 19 },
  }
  const seen = visible(drawn(restOnly))
  assert.ok(seen.includes('Visits by country Other countries 19'), seen)
  assert.ok(seen.includes('Visits by sending site Other sites 19'))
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
