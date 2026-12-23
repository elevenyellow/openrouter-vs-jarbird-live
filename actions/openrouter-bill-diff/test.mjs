import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildBillDiffAnalysis,
  extractModelIdsFromText,
  renderMarkdownReport,
  runAction,
  sanitizeReferralCode,
} from "./index.mjs";

const FIXTURE_SIGHTINGS = {
  prices_as_of: "2026-12-23T07:00:00Z",
  markup_rate: "0",
  birds: [{ name: "kestrel", status: "admitted", last_audit_at: "2026-12-22T00:00:00Z" }],
  models: [
    {
      id: "anthropic/claude-sonnet-5.5",
      list_pricing: { prompt: "0.000002", completion: "0.00001" },
      birds: [
        { name: "kestrel", status: "admitted", pricing: { prompt: "0.000001", completion: "0.000005" } },
      ],
    },
    {
      id: "openai/gpt-6.3-astra",
      list_pricing: {
        prompt: "0.000008",
        completion: "0.00004",
        overrides: [{ min_prompt_tokens: 272000, prompt: "0.000016", completion: "0.00006" }],
      },
      birds: [
        { name: "kestrel", status: "admitted", pricing: { prompt: "0.000004", completion: "0.00002" } },
      ],
    },
    {
      id: "anthropic/claude-opus-5.6",
      list_pricing: { prompt: "0.000004", completion: "0.00002" },
      birds: [
        { name: "kestrel", status: "admitted", pricing: { prompt: "0.000004", completion: "0.00002" } },
      ],
    },
  ],
};

test("sanitizeReferralCode accepts 8-16 lowercase alphanumerics and rejects invalid/injection strings", () => {
  assert.equal(sanitizeReferralCode("ab12cd34"), "ab12cd34");
  assert.equal(sanitizeReferralCode("  AB12CD34EF  "), "ab12cd34ef");
  assert.equal(sanitizeReferralCode("short"), "");
  assert.equal(sanitizeReferralCode("waytoolong123456789"), "");
  assert.equal(sanitizeReferralCode("bad<script>"), "");
  assert.equal(sanitizeReferralCode("abc_12345"), "");
});

test("extractModelIdsFromText finds qualified and bare cliff model IDs and skips :batch", () => {
  const sample = `
    providers:
      - id: openrouter:anthropic/claude-sonnet-5.5
      - id: openrouter:openai/gpt-6.3-astra
      - id: openrouter:anthropic/claude-opus-5.6:batch
    fallback: gemini-3.8-flash
  `;
  assert.deepEqual(extractModelIdsFromText(sample), [
    "anthropic/claude-sonnet-5.5",
    "google/gemini-3.8-flash",
    "openai/gpt-6.3-astra",
  ]);
});

test("buildBillDiffAnalysis flags Gemini 3.8 Flash doubling, GPT-6.3 Astra >272K cliff, and OpenRouter fee drag", () => {
  const analysis = buildBillDiffAnalysis({
    detectedIds: ["anthropic/claude-sonnet-5.5", "openai/gpt-6.3-astra", "google/gemini-3.8-flash", "anthropic/claude-opus-5.6"],
    sightings: FIXTURE_SIGHTINGS,
    monthlyTokensMillions: 50,
    openrouterFeePct: 8.0,
    referralCode: "ref1234567",
  });

  assert.equal(analysis.ctaUrl, "https://jarbird.com/?ref=ref1234567");
  assert.ok(analysis.warnings.some((w) => /Jan 1, 2027 price doubling/i.test(w)));
  assert.ok(analysis.warnings.some((w) => /272,000 prompt tokens/i.test(w)));
  assert.ok(analysis.warnings.some((w) => /8\.0% top-up fee drag/i.test(w)));

  // Sonnet 5.5: 80% * $2 + 20% * $10 = $3.60/M * 50M = $180 list; * 1.08 = $194.40 OR+fee; JB = $90
  const sonnet = analysis.rows.find((r) => r.id === "anthropic/claude-sonnet-5.5");
  assert.equal(sonnet.orListMonthlyUsd, 180);
  assert.equal(sonnet.orWithFeeMonthlyUsd, 194.4);
  assert.equal(sonnet.jbMonthlyUsd, 90);
  assert.equal(sonnet.savingsMonthlyUsd, 104.4);

  // List-only model Opus 5.6: still saves only the OpenRouter top-up fee, honestly marked belowList=false
  const opus = analysis.rows.find((r) => r.id === "anthropic/claude-opus-5.6");
  assert.equal(opus.belowList, false);

  const md = renderMarkdownReport(analysis);
  assert.match(md, /https:\/\/jarbird\.com\/\?ref=ref1234567/);
  assert.match(md, /https:\/\/jarbird\.com\/pricing\/prompt-caching\//);
  assert.match(md, /provider": \{"zdr": true\}/);
  assert.match(md, /list-cap \(0% markup\)/);
});

test("runAction writes GITHUB_OUTPUT and GITHUB_STEP_SUMMARY cleanly from scanned files", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-action-test-"));
  const cfgPath = path.join(dir, "promptfooconfig.yaml");
  const outPath = path.join(dir, "gh-output.txt");
  const sumPath = path.join(dir, "gh-summary.md");
  fs.writeFileSync(cfgPath, "model: openai/gpt-6.3-astra\nfallback: google/gemini-3.8-flash\n", "utf8");
  fs.writeFileSync(outPath, "", "utf8");
  fs.writeFileSync(sumPath, "", "utf8");

  const { analysis, markdown } = await runAction(
    {
      "INPUT_FILES-CHANGED": "promptfooconfig.yaml",
      "INPUT_MONTHLY-TOKENS-MILLIONS": "10",
      "INPUT_OPENROUTER-FEE-PCT": "5.5",
      "INPUT_REFERRAL-CODE": "invalid!!",
      GITHUB_OUTPUT: outPath,
      GITHUB_STEP_SUMMARY: sumPath,
    },
    { cwd: dir, feeds: { sightings: FIXTURE_SIGHTINGS, models: [] } }
  );

  assert.equal(analysis.referralCode, "");
  assert.equal(analysis.ctaUrl, "https://jarbird.com/compare/");
  assert.match(fs.readFileSync(outPath, "utf8"), /models-detected<<JARBIRD_EOF_/);
  assert.match(fs.readFileSync(outPath, "utf8"), /google\/gemini-3\.8-flash,openai\/gpt-6\.3-astra/);
  assert.equal(fs.readFileSync(sumPath, "utf8").trim(), markdown.trim());
});
