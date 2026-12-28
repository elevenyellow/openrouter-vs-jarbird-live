import assert from "node:assert/strict";
import test from "node:test";
import {
  README_END_MARKER,
  README_START_MARKER,
  renderLivePricesMarkdown,
  renderLiveSpreadsJson,
  renderReadmeBlock,
  selectFlagshipRows,
  updateReadmeContent,
} from "./update_live_spreads.mjs";

const FIXTURE = {
  data: {
    prices_as_of: "2026-12-28T01:27:55Z",
    markup_rate: "0",
    models: [
      {
        id: "anthropic/claude-opus-5.6",
        name: "Anthropic: Claude Opus 5.6",
        list_pricing: {
          prompt: "0.000004",
          completion: "0.00002",
          input_cache_read: "0.0000002",
        },
        birds: [
          {
            name: "banned-bird",
            status: "banned",
            pricing: { prompt: "0.0000001", completion: "0.0000005", input_cache_read: "0.00000001" },
          },
          {
            name: "pipit",
            status: "admitted",
            pricing: { prompt: "0.00000157", completion: "0.000007848", input_cache_read: "0.0000000785" },
          },
          {
            name: "kestrel",
            status: "admitted",
            pricing: { prompt: "0.000004", completion: "0.00002", input_cache_read: "0.0000002" },
          },
        ],
      },
      {
        id: "anthropic/claude-opus-5.6:batch",
        name: "Batch SKU ignored",
        list_pricing: { prompt: "0.000002", completion: "0.00001" },
        birds: [],
      },
      {
        id: "openai/gpt-6.3-astra",
        name: "OpenAI: GPT-6.3 Astra",
        list_pricing: {
          prompt: "0.000008",
          completion: "0.00004",
          input_cache_read: "0.0000004",
        },
        birds: [
          {
            name: "expensive-bird",
            status: "admitted",
            pricing: { prompt: "0.000009", completion: "0.000045" },
          },
        ],
      },
    ],
  },
};

test("selectFlagshipRows ignores banned birds and :batch SKUs, and caps at list price", () => {
  const summary = selectFlagshipRows(FIXTURE);
  assert.equal(summary.pricesAsOf, "2026-12-28T01:27:55Z");
  assert.equal(summary.markupRatePct, 0);
  assert.equal(summary.totalCatalogModels, 2);
  assert.equal(summary.rows.length, 2);

  const opus = summary.rows[0];
  assert.equal(opus.id, "anthropic/claude-opus-5.6");
  assert.equal(opus.bestBird, "pipit");
  assert.equal(opus.discountPct, 60.8);
  assert.ok(Math.abs(opus.jarbirdIn - 1.57) < 1e-6);

  const astra = summary.rows[1];
  assert.equal(astra.id, "openai/gpt-6.3-astra");
  assert.equal(astra.bestBird, null);
  assert.equal(astra.discountPct, 0);
  assert.equal(astra.jarbirdIn, 8);
  assert.equal(astra.jarbirdOut, 40);
});

test("renderLivePricesMarkdown and renderLiveSpreadsJson output valid markdown and flat Shields.io JSON", () => {
  const summary = selectFlagshipRows(FIXTURE);
  const md = renderLivePricesMarkdown(summary);
  assert.match(md, /2026-12-28T01:27:55Z/);
  assert.match(md, /anthropic\/claude-opus-5\.6/);
  assert.match(md, /-60\.8%/);
  assert.match(md, /0\.0% \(list-capped\)/);
  assert.match(md, /provider.*zdr.*true/);
  assert.doesNotMatch(md, /JarBird/);

  const parsed = JSON.parse(renderLiveSpreadsJson(summary));
  assert.equal(parsed.prices_as_of, "2026-12-28T01:27:55Z");
  assert.equal(parsed.markup_rate_pct, "0%");
  assert.match(parsed.badges.claude_opus_5_6, /^-60\.8%/);
  assert.match(parsed.badges.gpt_6_3_astra, /^list cap/);
});

test("updateReadmeContent replaces marker block idempotently", () => {
  const summary = selectFlagshipRows(FIXTURE);
  const block = renderReadmeBlock(summary);
  const initial = `# Header\n\n${README_START_MARKER}\nold content\n${README_END_MARKER}\n\n## Footer\n`;
  const once = updateReadmeContent(initial, block);
  const twice = updateReadmeContent(once, block);
  assert.equal(once, twice);
  assert.match(once, /# Header/);
  assert.match(once, /## Footer/);
  assert.match(once, /anthropic\/claude-opus-5\.6/);
});
