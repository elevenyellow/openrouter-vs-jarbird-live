import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const {
  JARBIRD_BASE_URL,
  JARBIRD_PRICING_URL,
  buildQuickPickItems,
  fetchLiveSightings,
  formatPct,
  formatRate,
  formatStatusBarLabel,
  parseSightings,
} = require("./sightings.js");

const FIXTURE = {
  data: {
    prices_as_of: "2026-12-25T01:13:48Z",
    markup_rate: 0,
    models: [
      {
        id: "anthropic/claude-opus-5.6",
        name: "Anthropic: Claude Opus 5.6",
        list_pricing: {
          prompt: "0.000004",
          completion: "0.00002",
          input_cache_read: "0.0000002",
          input_cache_write: "0.000005",
        },
        birds: [
          { name: "finch", status: "banned", pricing: { prompt: "0.0000001", completion: "0.0000005" } },
          {
            name: "pipit",
            status: "admitted",
            pricing: {
              prompt: "0.00000132",
              completion: "0.0000066",
              input_cache_read: "0.000000066",
              input_cache_write: "0.00000165",
            },
          },
        ],
      },
      {
        id: "anthropic/claude-opus-5.6:batch",
        list_pricing: { prompt: "0.000002", completion: "0.00001" },
        birds: [],
      },
      {
        id: "openai/gpt-6.3-astra",
        name: "OpenAI: GPT-6.3 Astra",
        list_pricing: { prompt: "0.000008", completion: "0.00004", input_cache_read: "0.0000004" },
        birds: [],
      },
    ],
  },
};

test("parseSightings ignores banned birds, excludes :batch rows, and computes list & batch spreads", () => {
  const parsed = parseSightings(FIXTURE);
  assert.equal(parsed.pricesAsOf, "2026-12-25T01:13:48Z");
  assert.equal(parsed.rows.length, 2);

  const opus = parsed.rows.find((r) => r.id === "anthropic/claude-opus-5.6");
  assert.equal(opus.bestBird, "pipit");
  assert.equal(opus.hasDiscount, true);
  assert.equal(formatRate(opus.spotIn), "$1.32");
  assert.equal(formatPct(opus.discountVsListPct), "-67%");
  assert.equal(formatPct(opus.discountVsBatchPct), "-34%");

  const astra = parsed.rows.find((r) => r.id === "openai/gpt-6.3-astra");
  assert.equal(astra.hasDiscount, false);
  assert.equal(astra.bestBird, null);
  assert.equal(formatRate(astra.spotIn), "$8.00");
});

test("formatStatusBarLabel highlights Claude Opus 5.6 live savings and builds QuickPick items", () => {
  const parsed = parseSightings(FIXTURE);
  const status = formatStatusBarLabel(parsed);
  assert.equal(status.text, "$(pulse) Jarbird: Opus 5.6 -67%");
  assert.match(status.tooltip, /anthropic\/claude-opus-5\.6/);

  const items = buildQuickPickItems(parsed);
  assert.equal(items.length, 2);
  assert.equal(items[0].label, "anthropic/claude-opus-5.6");
  assert.match(items[0].description, /-67% via pipit/);
  assert.match(items[0].detail, /OR :batch \$2\.00\/\$10\.00 \(-34%\)/);
  assert.match(items[0].detail, /Cache read \$0\.066 vs \$0\.200/);
});

test("fetchLiveSightings parses HTTP 200 JSON and surfaces non-200 errors cleanly", async () => {
  const ok = await fetchLiveSightings(async () => ({ ok: true, json: async () => FIXTURE }));
  assert.equal(ok.rows.length, 2);

  await assert.rejects(
    () => fetchLiveSightings(async () => ({ ok: false, status: 503 })),
    /HTTP 503/
  );
});

test("package.json, LICENSE, and icon.png meet Open VSX / VS Code Marketplace metadata requirements", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf8"));
  assert.equal(pkg.name, "jarbird-live-spreads");
  assert.equal(pkg.publisher, "elevenyellow");
  assert.equal(pkg.engines.vscode, "^1.85.0");
  assert.equal(pkg.license, "MIT");
  assert.equal(pkg.icon, "icon.png");
  assert.equal(JARBIRD_BASE_URL, "https://jarbird.com/api/v1");
  assert.equal(JARBIRD_PRICING_URL, "https://jarbird.com/pricing/");

  assert.ok(fs.existsSync(path.join(__dirname, "LICENSE")));
  const png = fs.readFileSync(path.join(__dirname, "icon.png"));
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 128);
  assert.equal(png.readUInt32BE(20), 128);
});
