import test from "node:test";
import assert from "node:assert/strict";
import {
  checkRelayAuditStatus,
  compareModelPrices,
  diffOpenRouterBill,
  parseCsv,
  PRIVACY_DISCLOSURE,
} from "../src/pricing.mjs";
import {
  formatAuditMarkdown,
  formatBillDiffMarkdown,
  formatCompareMarkdown,
} from "../src/format.mjs";
import { SAMPLE_MODELS, SAMPLE_SIGHTINGS } from "./fixtures.mjs";

test("compareModelPrices identifies discounted vs list-only models honestly and models 5.5% reload fee", () => {
  const res = compareModelPrices(SAMPLE_SIGHTINGS, SAMPLE_MODELS);
  assert.equal(res.summary.total_matched, 3); // batch excluded by default
  assert.equal(res.summary.below_list_count, 2);
  assert.equal(res.summary.at_list_or_no_discount_count, 1);
  assert.deepEqual(res.list_only_model_ids, ["anthropic/claude-opus-5.6"]);

  const sonnet = res.models.find((m) => m.id === "anthropic/claude-sonnet-5.5");
  assert.equal(sonnet.has_below_list_route, true);
  assert.equal(sonnet.best_route, "kestrel");
  assert.equal(sonnet.openrouter_list_per_1m.prompt, 2);
  assert.equal(sonnet.jarbird_spot_per_1m.prompt, 1);
  assert.equal(sonnet.blended_gap_vs_list_pct, 50);
  // OR + 5.5% fee: 2 * 1.055 = 2.11
  assert.ok(Math.abs(sonnet.openrouter_with_reload_fee_per_1m.prompt - 2.11) < 1e-9);
  // 1 - (1 / 2.11) = 52.61%
  assert.equal(sonnet.blended_gap_vs_openrouter_plus_fee_pct, 52.61);

  const opus56 = res.models.find((m) => m.id === "anthropic/claude-opus-5.6");
  assert.equal(opus56.has_below_list_route, false);
  assert.equal(opus56.best_route, "openrouter_list_fallback");
  assert.equal(opus56.blended_gap_vs_list_pct, 0);
  assert.match(opus56.note, /No below-list admitted relay route/i);
  assert.equal(res.disclosure, PRIVACY_DISCLOSURE);

  const md = formatCompareMarkdown(res);
  assert.match(md, /provider": \{"zdr": true\}/);
  assert.match(md, /anthropic\/claude-opus-5\.6/);
});

test("diffOpenRouterBill parses OpenRouter CSV with cache reads, cache writes, and ZDR split", () => {
  const csv = [
    "model,prompt_tokens,cached_tokens,cache_write_tokens_5m,completion_tokens,recorded_usd,zdr",
    // Non-PII cached call on sonnet-5.5:
    // uncached=2000, cached=16000, write=2000, completion=1000
    // OR list: 2000*2e-6 + 16000*1e-7 + 2000*2.5e-6 + 1000*1e-5 = 0.004 + 0.0016 + 0.005 + 0.01 = 0.0206
    // Kestrel (50% off): 0.0103
    "anthropic/claude-sonnet-5.5,20000,16000,2000,1000,0.0206,false",
    // Explicit ZDR call on sonnet-5.5:
    // uncached=10000, completion=1000 => OR list: 0.02 + 0.01 = 0.03; ZDR stays 0.03
    "anthropic/claude-sonnet-5.5,10000,0,0,1000,0.03,true",
    // List-only model claude-opus-5.6:
    // uncached=10000, completion=500 => OR list: 0.04 + 0.01 = 0.05; JB also 0.05
    "anthropic/claude-opus-5.6,10000,0,0,500,0.05,false",
  ].join("\n");

  const res = diffOpenRouterBill(SAMPLE_SIGHTINGS, SAMPLE_MODELS, { csv_or_items: csv });
  assert.equal(res.priced_rows, 3);
  assert.equal(res.unpriced_rows.length, 0);

  // Total OR list = 0.0206 + 0.03 + 0.05 = 0.1006
  assert.ok(Math.abs(res.totals.openrouter_list_usd - 0.1006) < 1e-10);
  // Total JB with explicit ZDR row = 0.0103 + 0.03 + 0.05 = 0.0903
  assert.ok(Math.abs(res.totals.jarbird_with_zdr_split_usd - 0.0903) < 1e-10);
  // ZDR list portion = 0.03; relay portion = 0.0103 + 0.05 = 0.0603
  assert.ok(Math.abs(res.totals.zdr_list_portion_usd - 0.03) < 1e-10);
  assert.ok(Math.abs(res.totals.discount_relay_portion_usd - 0.0603) < 1e-10);
  // Savings vs list = 0.0103
  assert.ok(Math.abs(res.totals.savings_vs_list_usd - 0.0103) < 1e-10);
  // OR with 5.5% fee = 0.1006 * 1.055 = 0.106133
  assert.ok(Math.abs(res.totals.openrouter_with_reload_fee_usd - 0.106133) < 1e-10);

  const md = formatBillDiffMarkdown(res);
  assert.match(md, /ZDR list portion/);
  assert.match(md, /anthropic\/claude-sonnet-5\.5/);
});

test("diffOpenRouterBill supports JSON items, canonical slugs, global zdr_share, and rejects invalid cache counts", () => {
  const res = diffOpenRouterBill(SAMPLE_SIGHTINGS, SAMPLE_MODELS, {
    csv_or_items: [
      {
        model: "anthropic/claude-sonnet-5.5-20261101", // canonical_slug lookup
        prompt_tokens: 1_000_000,
        cached_tokens: 0,
        completion_tokens: 0,
      },
      {
        model: "unknown/model-x",
        prompt_tokens: 1000,
        completion_tokens: 100,
      },
    ],
    zdr_share: 0.25,
  });

  // 1M prompt on sonnet-5.5: list=$2.00, kestrel=$1.00. With 25% ZDR: 0.25*2 + 0.75*1 = $1.25
  assert.equal(res.priced_rows, 1);
  assert.equal(res.unpriced_rows.length, 1);
  assert.ok(Math.abs(res.totals.openrouter_list_usd - 2.0) < 1e-10);
  assert.ok(Math.abs(res.totals.jarbird_with_zdr_split_usd - 1.25) < 1e-10);
  assert.ok(Math.abs(res.totals.zdr_list_portion_usd - 0.5) < 1e-10);
  assert.ok(Math.abs(res.totals.discount_relay_portion_usd - 0.75) < 1e-10);

  assert.throws(
    () =>
      diffOpenRouterBill(SAMPLE_SIGHTINGS, SAMPLE_MODELS, {
        csv_or_items: [
          { model: "anthropic/claude-sonnet-5.5", prompt_tokens: 100, cached_tokens: 200, completion_tokens: 10 },
        ],
      }),
    /exceeds prompt_tokens/
  );
});

test("checkRelayAuditStatus reports global register and per-model bird statuses with last_audit_at", () => {
  const globalRes = checkRelayAuditStatus(SAMPLE_SIGHTINGS);
  assert.equal(globalRes.bird_status_counts.admitted, 3);
  assert.equal(globalRes.bird_status_counts.quarantined, 1);
  assert.equal(globalRes.bird_status_counts.banned, 1);

  const modelRes = checkRelayAuditStatus(SAMPLE_SIGHTINGS, { model: "anthropic/claude-sonnet-5.5" });
  assert.equal(modelRes.models.length, 1);
  const m = modelRes.models[0];
  assert.equal(m.admitted_route_count, 2);
  assert.equal(m.below_list_admitted_count, 2);
  assert.equal(m.quarantined_route_count, 1);
  assert.equal(m.banned_route_count, 1);
  const kestrel = m.routes.find((r) => r.bird === "kestrel");
  assert.equal(kestrel.last_audit_at, "2026-12-08T04:16:53Z");
  assert.equal(kestrel.is_below_list, true);

  const md = formatAuditMarkdown(modelRes);
  assert.match(md, /2026-12-08T04:16:53Z/);
  assert.match(md, /quarantined/);
  assert.match(md, /banned/);
});

test("parseCsv handles quoted fields and CRLF cleanly", () => {
  const rows = parseCsv('model,prompt_tokens,completion_tokens\r\n"anthropic/claude-sonnet-5.5",100,50\r\n');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].model, "anthropic/claude-sonnet-5.5");
  assert.equal(rows[0].prompt_tokens, "100");
});
