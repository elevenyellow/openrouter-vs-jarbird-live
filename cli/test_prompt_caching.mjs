// Run from a checkout with node --test cli/test_prompt_caching.mjs. No browser or network required.
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = file('../offline/prompt-caching.html');
const data = JSON.parse(html.match(/id="snapshot">([\s\S]+?)<\/script>/)[1]);
const logic = html.match(/<script id="pricing">([\s\S]+?)<\/script>/)[1];
const {readOffers, compare, minimumReads, money, parseRate} = runInNewContext(
  logic + '\n;({readOffers, compare, minimumReads, money, parseRate})'
);
const offers = readOffers(data);
const counts = {calls: 16, prefix: 16000, fresh: 500, output: 250};
const example = (orReads, jbReads, route = 'best') => compare(offers, counts, orReads, jbReads, route);

test('embedded prices exactly match the original independent rate file and dates', () => {
  assert.deepEqual(data, JSON.parse(file('./sonnet-rates.json')));
  assert.equal(data.prices_as_of, '2026-12-20T02:24:48Z');
  assert.equal(data.fetched_at, '2026-12-20T02:39:32.297828+00:00');
  assert.deepEqual(Array.from(offers, o => o.name), ['list','kestrel','linnet','robin']);
});

test('the cold call pays once for the prefix and every repeat can read it', () => {
  const {reference, selected, difference} = example(15, 15);
  assert.equal(reference.write, parseRate('0.0435'));
  assert.equal(reference.read, parseRate('0.0051'));
  assert.equal(reference.plain, parseRate('0.568'));
  assert.equal(reference.batch, parseRate('0.12'));
  assert.equal(selected.name, 'robin');
  assert.equal(selected.write, 103747442485223930354606250n);
  assert.equal(selected.read, 15979491141402306514382250n);
  assert.equal(selected.batch, 343439809606258528070340000n);
  assert.equal(difference, reference.batch - selected.batch);
});

test('fewer reads can reverse the comparison and the first attainable crossover is exact', () => {
  const {reference, selected, difference} = example(15, 0);
  assert.equal(selected.batch, selected.write * 16n);
  assert.ok(difference < 0n);
  assert.equal(minimumReads(selected, counts.calls, reference.batch), 6);
  assert.ok(example(15, 5).difference < 0n);
  assert.ok(example(15, 6).difference > 0n);
  assert.equal(minimumReads(selected, 16, selected.batch), 0);
  assert.equal(minimumReads(selected, 16, selected.read * 16n), null);
});

test('the list fallback uses the Jarbird read count and correctly reports parity', () => {
  assert.equal(example(12, 12, 'list').difference, 0n);
  assert.equal(example(12, 11, 'list').difference, -parseRate('0.0384'));
  assert.equal(example(0, 0, 'list').reference.batch, parseRate('0.696'));
  assert.equal(minimumReads(example(12, 0, 'list').selected, 16, example(12, 0).reference.batch), 12);
});

test('only complete admitted offers count, whole-route ties retain the list', () => {
  const copy = structuredClone(data);
  copy.model.birds = [
    {status: 'banned', name: 'bad', pricing: {...data.openrouter, prompt:'0'}},
    {status: 'admitted', name: 'missing', pricing: {...data.openrouter, input_cache_write:null}},
    {status: 'admitted', name: 'extra', pricing: {...data.openrouter, request:'0.1'}},
    {status: 'admitted', name: 'tier', pricing: {...data.openrouter, overrides:[{}]}},
    {status: 'admitted', name: 'same', pricing: data.openrouter},
  ];
  const valid = readOffers(copy);
  assert.deepEqual(Array.from(valid, o => o.name), ['list', 'same']);
  assert.equal(compare(valid, counts, 0, 0, 'best').selected.name, 'list');
  assert.throws(() => compare(valid, counts, 0, 0, 'missing'));
  copy.model.birds = [];
  assert.equal(compare(readOffers(copy), counts, 15, 15, 'best').difference, 0n);
});

test('the two published list vectors have to agree before pricing', () => {
  for (const key of ['prompt','completion','input_cache_write','input_cache_read']) {
    const copy = structuredClone(data);
    copy.openrouter[key] = '0';
    assert.throws(() => readOffers(copy), /disagree/);
  }
  for (const value of [null, 0, '1.1', '-1', '2e-6', '0.' + '1'.repeat(29)]) {
    assert.throws(() => parseRate(value));
  }
});

test('one request, no prefix, zero price and sub-display-unit differences', () => {
  const {reference} = compare(offers, {...counts,calls:1}, 0, 0, 'best');
  assert.equal(reference.batch, reference.write);
  const noPrefix = compare(offers, {...counts,prefix:0}, 0, 0, 'best');
  assert.equal(noPrefix.selected.batch, noPrefix.selected.plain);
  assert.equal(parseRate('0'), 0n);
  assert.equal(money(0n), '$0.00');
  assert.equal(money(1n), '<$0.000001');
  assert.equal(money(parseRate('0.9999995')), '$1.00');
});

test('invalid workloads cannot treat the initial call as a cache hit', () => {
  for (const [overrides, reads] of [[{}, 16],[{}, -1],[{}, 0.5],[{calls:0},0],
    [{output:-1},0],[{prefix:0},1],[{prefix:0,fresh:0},0],[{fresh:1000001},0]]) {
    assert.throws(() => compare(offers, {...counts,...overrides}, 0, reads, 'best'));
  }
});

test('Sonnet context includes the prefix on every call, even with a cache read', () => {
  const full = {calls:2, prefix:870000, fresh:2000, output:128000};
  assert.doesNotThrow(() => compare(offers, full, 1, 1, 'best'));
  for (const field of ['prefix', 'fresh']) {
    assert.throws(() => compare(offers, {...full, [field]:full[field] + 1}, 1, 1, 'best'), /1,000,000/);
  }
  assert.throws(() => compare(offers, {...counts, output:128001}, 0, 0, 'best'), /128,000/);
  assert.match(html, /id="output"[^>]*max="128000"/);
  assert.match(html, /including billed reasoning/);
});

test('short prefixes require plain pricing, and passing the prediction gate promises no hit', () => {
  for (const prefix of [1, 511]) {
    for (const fresh of [0, 2000]) {
      assert.throws(() => compare(offers, {...counts, prefix, fresh}, 1, 1, 'best'), /512-token/);
    }
  }
  assert.doesNotThrow(() => compare(offers, {...counts, prefix:512, fresh:0}, 1, 1, 'best'));
  const {reference} = compare(offers, {...counts, prefix:0, fresh:511}, 0, 0, 'best');
  assert.equal(reference.plain, reference.batch);
  assert.match(html, /never guarantees a cache hit/);
  assert.match(html, /five-minute <code>cache_control<\/code>/);
});

test('the archived calculator still works without a network dependency', () => {
  assert.match(html, /href="\.\.\/site\/cache\.html"/);
  assert.match(html, /<title>OpenRouter vs Jarbird prompt caching calculator/);
  assert.doesNotMatch(html, /\bfetch\s*\(|XMLHttpRequest|<script[^>]*\bsrc=|localStorage|sessionStorage/);
  for (const path of ['docs/', 'app/signup']) {
    const tag = 'utm_source=gh_pages&amp;utm_medium=calculator&amp;utm_campaign=d3cache';
    assert.ok(html.includes('href="https://jarbird.com/' + path + '?' + tag));
  }
});

test('legacy Pages URLs redirect without scripts or forwarded parameters and stay out of the sitemap', () => {
  const sitemap = file('../site/sitemap.xml');
  assert.ok(sitemap.includes('/cache.html</loc>'));
  for (const [slug, dir, medium, campaign] of [
    ['prompt-caching', 'pricing', 'calculator', 'd3cache'],
    ['openrouter-migration', 'docs', 'guide', 'd3migrate'],
  ]) {
    const page = file('../site/' + slug + '.html');
    const canonical = 'https://jarbird.com/' + dir + '/' + slug + '/';
    const target = canonical + '?utm_source=gh_pages&amp;utm_medium=' + medium + '&amp;utm_campaign=' + campaign;
    assert.ok(page.includes('<link rel="canonical" href="' + canonical + '">'));
    assert.ok(page.includes('<meta name="robots" content="noindex">'));
    assert.ok(page.includes('<meta name="referrer" content="no-referrer">'));
    assert.deepEqual(page.match(/<meta http-equiv="refresh"[^>]+>/gi), [
      '<meta http-equiv="refresh" content="0; url=' + target + '">',
    ]);
    assert.deepEqual(page.match(/<a [^>]+>/gi), ['<a href="' + target + '">']);
    assert.match(page, /<a [^>]+>[^<]+<\/a>/);
    assert.doesNotMatch(page, /<script|<form|<base|\son\w+=/i);
    assert.ok(!sitemap.includes('/' + slug + '.html'));
  }
});
