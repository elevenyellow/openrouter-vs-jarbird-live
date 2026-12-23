import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildJarbirdModelUrl,
  extractModelIdFromHref,
  formatOverlayPill,
  indexSightings,
  sanitizeReferralCode,
} from "./pricing.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));

test("manifest.json is strict MV3 with minimal host permissions and Firefox gecko id", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["storage"]);
  assert.deepEqual(manifest.host_permissions, ["https://openrouter.ai/*", "https://jarbird.com/api/v1/*"]);
  assert.deepEqual(manifest.content_scripts[0].matches, ["https://openrouter.ai/models*"]);
  assert.ok(manifest.browser_specific_settings?.gecko?.id);
});

test("content.js avoids innerHTML and eval for strict extension store compliance", () => {
  const src = fs.readFileSync(path.join(DIR, "content.js"), "utf8");
  assert.doesNotMatch(src, /innerHTML|outerHTML|document\.write|\beval\(/);
  assert.ok(src.split("\n").length < 150, "content.js should stay compact (<150 LOC)");
});

test("extractModelIdFromHref extracts canonical model slugs and skips non-model routes", () => {
  assert.equal(extractModelIdFromHref("/anthropic/claude-sonnet-5.5"), "anthropic/claude-sonnet-5.5");
  assert.equal(extractModelIdFromHref("https://openrouter.ai/models/openai/gpt-6.3-astra"), "openai/gpt-6.3-astra");
  assert.equal(extractModelIdFromHref("/docs/overview"), null);
  assert.equal(extractModelIdFromHref("https://example.com/anthropic/claude-sonnet-5.5"), null);
});

test("indexSightings computes 5.5% fee-adjusted savings, list-cap fallback, and referral URLs", () => {
  const idx = indexSightings(
    {
      data: {
        models: [
          {
            id: "anthropic/claude-sonnet-5.5",
            list_pricing: { prompt: "0.000002", completion: "0.00001" },
            birds: [{ name: "kestrel", status: "admitted", pricing: { prompt: "0.000001", completion: "0.000005" } }],
          },
          {
            id: "anthropic/claude-opus-5.6",
            list_pricing: { prompt: "0.000004", completion: "0.00002" },
            birds: [{ name: "kestrel", status: "admitted", pricing: { prompt: "0.000004", completion: "0.00002" } }],
          },
          {
            id: "anthropic/claude-opus-5.6:batch",
            list_pricing: { prompt: "0.000002", completion: "0.00001" },
            birds: [],
          },
        ],
      },
    },
    5.5
  );

  assert.equal(idx.has("anthropic/claude-opus-5.6:batch"), false);

  const sonnet = idx.get("anthropic/claude-sonnet-5.5");
  assert.equal(sonnet.hasBelowListRoute, true);
  assert.equal(sonnet.savedVsListPct, 50);
  // 1 - (1 / 1.055) / 2 = 52.6%
  assert.equal(sonnet.savedVsFeePct, 52.6);
  assert.match(formatOverlayPill(sonnet), /JarBird \$1\.00\/\$5\.00 \(-52\.6% vs OR\+5\.5%\)/);

  const opus = idx.get("anthropic/claude-opus-5.6");
  assert.equal(opus.hasBelowListRoute, false);
  assert.match(formatOverlayPill(opus), /list cap · 0% markup/);

  assert.equal(
    buildJarbirdModelUrl("anthropic/claude-sonnet-5.5", ""),
    "https://jarbird.com/docs/models/anthropic/claude-sonnet-5.5/"
  );
  assert.equal(
    buildJarbirdModelUrl("anthropic/claude-sonnet-5.5", "ref9876543"),
    "https://jarbird.com/docs/models/anthropic/claude-sonnet-5.5/?ref=ref9876543"
  );
  assert.equal(sanitizeReferralCode("BAD<IMG>"), "");
});
