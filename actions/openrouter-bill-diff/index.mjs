#!/usr/bin/env node
/**
 * Zero-dependency, zero-API-key GitHub Action:
 * Scans PR diffs / config files for LLM model IDs, compares live JarBird sightings
 * against OpenRouter list + top-up fee drag, flags live Dec 2026 cost cliffs,
 * and writes a crisp Markdown summary (with optional sanitized ?ref= CTA).
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export const DEFAULT_SIGHTINGS_URL = "https://jarbird.com/api/v1/sightings";
export const DEFAULT_MODELS_URL = "https://jarbird.com/api/v1/models?limit=1000";
export const USER_AGENT = "jarbird-bill-diff-action/0.1.0 (+https://github.com/elevenyellow/openrouter-vs-jarbird-live)";

const REF_CODE_RE = /^[a-z0-9]{8,16}$/;
const QUALIFIED_MODEL_RE =
  /\b((?:anthropic|openai|google|deepseek|x-ai|meta-llama|mistralai|qwen)\/[a-z0-9][a-z0-9._:-]{2,64})\b/gi;
const BARE_CLIFF_MODEL_RE =
  /\b(gemini-3\.8-flash|gpt-6\.3-astra|gpt-6\.2-astra|claude-sonnet-5\.5|claude-opus-5\.5|claude-fable-5\.2)\b/gi;

const BARE_TO_CANONICAL = {
  "gemini-3.8-flash": "google/gemini-3.8-flash",
  "gpt-6.3-astra": "openai/gpt-6.3-astra",
  "gpt-6.2-astra": "openai/gpt-6.2-astra",
  "claude-sonnet-5.5": "anthropic/claude-sonnet-5.5",
  "claude-opus-5.5": "anthropic/claude-opus-5.5",
  "claude-fable-5.2": "anthropic/claude-fable-5.2",
};

const DEFAULT_CONFIG_GLOB_NAMES = new Set([
  "promptfooconfig.yaml",
  "promptfooconfig.yml",
  "promptfooconfig.json",
  "opencode.json",
  "litellm_config.yaml",
  "litellm_config.yml",
  ".env.example",
  "models.json",
]);

const SCANNABLE_EXTS = new Set([".json", ".yaml", ".yml", ".ts", ".tsx", ".js", ".mjs", ".cjs", ".py", ".env", ".toml"]);

export function sanitizeReferralCode(raw) {
  const cleaned = String(raw || "").trim().toLowerCase();
  return REF_CODE_RE.test(cleaned) ? cleaned : "";
}

export function extractModelIdsFromText(text) {
  const found = new Set();
  const content = String(text || "");
  for (const match of content.matchAll(QUALIFIED_MODEL_RE)) {
    const id = match[1].toLowerCase().replace(/[.,;:]+$/, "");
    if (!id.endsWith(":batch")) found.add(id);
  }
  for (const match of content.matchAll(BARE_CLIFF_MODEL_RE)) {
    const canonical = BARE_TO_CANONICAL[match[1].toLowerCase()];
    if (canonical) found.add(canonical);
  }
  return Array.from(found).sort();
}

export function collectCandidateFiles(filesChangedInput = "", cwd = process.cwd()) {
  const explicit = String(filesChangedInput || "")
    .split(/[\r\n\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (explicit.length > 0) {
    return explicit.filter((f) => fs.existsSync(path.resolve(cwd, f)));
  }

  // Try git diff against HEAD~1 first
  try {
    const out = execFileSync("git", ["diff", "--name-only", "HEAD~1", "HEAD"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const diffFiles = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((f) => f && SCANNABLE_EXTS.has(path.extname(f).toLowerCase()) && fs.existsSync(path.resolve(cwd, f)));
    if (diffFiles.length > 0) return diffFiles;
  } catch {
    // Fallback to shallow workspace scan
  }

  const fallback = [];
  for (const entry of fs.readdirSync(cwd, { withFileTypes: true })) {
    if (entry.isFile() && DEFAULT_CONFIG_GLOB_NAMES.has(entry.name)) {
      fallback.push(entry.name);
    }
  }
  return fallback;
}

export async function fetchPublicFeeds({
  sightingsUrl = DEFAULT_SIGHTINGS_URL,
  modelsUrl = DEFAULT_MODELS_URL,
  fetchImpl = globalThis.fetch,
  timeoutMs = 15_000,
} = {}) {
  const getJson = async (url, label) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetchImpl(url, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        signal: controller.signal,
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${label}`);
      return await resp.json();
    } finally {
      clearTimeout(timer);
    }
  };

  const [sightingsRaw, modelsRaw] = await Promise.all([
    getJson(sightingsUrl, "sightings"),
    getJson(modelsUrl, "models"),
  ]);
  const sightings = sightingsRaw?.data ?? sightingsRaw;
  const models = Array.isArray(modelsRaw?.data) ? modelsRaw.data : Array.isArray(modelsRaw) ? modelsRaw : [];
  return { sightings, models };
}

function bestAdmittedOffer(sightingsModel) {
  const lp = sightingsModel?.list_pricing;
  if (!lp || lp.prompt == null || lp.completion == null) return null;
  const listIn = Number(lp.prompt) * 1e6;
  const listOut = Number(lp.completion) * 1e6;
  const listBlended = listIn * 0.8 + listOut * 0.2;

  let best = { route: "list_fallback", inPer1M: listIn, outPer1M: listOut, blended: listBlended, belowList: false };
  for (const bird of sightingsModel.birds || []) {
    if (bird.status !== "admitted" || !bird.pricing) continue;
    if (bird.pricing.prompt == null || bird.pricing.completion == null) continue;
    const bIn = Number(bird.pricing.prompt) * 1e6;
    const bOut = Number(bird.pricing.completion) * 1e6;
    const bBlended = bIn * 0.8 + bOut * 0.2;
    if (bBlended < best.blended && (bIn < listIn || bOut < listOut)) {
      best = { route: bird.name, inPer1M: bIn, outPer1M: bOut, blended: bBlended, belowList: true };
    }
  }
  return {
    id: sightingsModel.id,
    listIn,
    listOut,
    listBlended,
    jbIn: best.inPer1M,
    jbOut: best.outPer1M,
    jbBlended: best.blended,
    route: best.route,
    belowList: best.belowList,
    overrides: Array.isArray(lp.overrides) ? lp.overrides : [],
  };
}

export function detectCostCliffs(detectedIds, sightingsById, { monthlyTokensMillions, openrouterFeePct }) {
  const warnings = [];
  const feeRate = Number(openrouterFeePct) || 5.5;

  for (const id of detectedIds) {
    if (id.includes("gemini-3.8-flash")) {
      warnings.push(
        `⚠️ **\`${id}\` Jan 1, 2027 price doubling:** scheduled to double from **$0.75 / $3.75** to **$1.50 / $7.50 per MTok** on January 1, 2027. Re-check routing and caching budgets before year-end.`
      );
    }

    const row = sightingsById.get(id);
    if (id.includes("gpt-6.3-astra")) {
      const ov = row?.overrides?.[0];
      if (ov && ov.min_prompt_tokens) {
        const baseIn = row.listIn.toFixed(2);
        const baseOut = row.listOut.toFixed(2);
        const tierIn = (Number(ov.prompt) * 1e6).toFixed(2);
        const tierOut = (Number(ov.completion) * 1e6).toFixed(2);
        warnings.push(
          `⚠️ **\`${id}\` long-context price cliff (>${Number(ov.min_prompt_tokens).toLocaleString()} prompt tokens):** OpenRouter list pricing jumps from **$${baseIn} / $${baseOut}** to **$${tierIn} / $${tierOut} per MTok** above ${Number(ov.min_prompt_tokens).toLocaleString()} prompt tokens.`
        );
      } else {
        warnings.push(
          `⚠️ **\`${id}\` >272K context price cliff:** prompts exceeding 272,000 tokens cross into long-context tier pricing (2x input / 1.5x output; up to $20/$75 MTok on direct/tier schedules).`
        );
      }
    } else if (row?.overrides?.length) {
      const ov = row.overrides[0];
      const tierIn = (Number(ov.prompt) * 1e6).toFixed(2);
      const tierOut = (Number(ov.completion) * 1e6).toFixed(2);
      warnings.push(
        `⚠️ **\`${id}\` long-context tier (>${Number(ov.min_prompt_tokens).toLocaleString()} prompt tokens):** list pricing steps up to **$${tierIn} / $${tierOut} per MTok**.`
      );
    }
  }

  warnings.push(
    `💸 **OpenRouter ${feeRate.toFixed(1)}% top-up fee drag:** modeled on **${monthlyTokensMillions}M tokens/mo** (80% input / 20% output). Standard card top-ups add 5.5% (+$0.80), Business 8.0%, Crypto 5.0%; JarBird currently charges **0% beta markup** capped at OpenRouter list.`
  );

  return warnings;
}

export function buildBillDiffAnalysis({
  detectedIds,
  sightings,
  monthlyTokensMillions = 50,
  openrouterFeePct = 5.5,
  referralCode = "",
}) {
  const feeMult = 1 + Number(openrouterFeePct) / 100;
  const volM = Number(monthlyTokensMillions) > 0 ? Number(monthlyTokensMillions) : 50;
  const cleanRef = sanitizeReferralCode(referralCode);

  const sightingsById = new Map();
  for (const m of sightings?.models || []) {
    const evaluated = bestAdmittedOffer(m);
    if (evaluated) sightingsById.set(m.id.toLowerCase(), evaluated);
  }

  const rows = detectedIds.map((id) => {
    const info = sightingsById.get(id.toLowerCase());
    if (!info) {
      return {
        id,
        inCatalog: false,
        status: "not_in_jarbird_catalog",
        orListMonthlyUsd: null,
        orWithFeeMonthlyUsd: null,
        jbMonthlyUsd: null,
        savingsMonthlyUsd: null,
        savingsPct: null,
      };
    }
    const orListMonthly = info.listBlended * volM;
    const orWithFeeMonthly = orListMonthly * feeMult;
    const jbMonthly = info.jbBlended * volM;
    const savingsMonthly = orWithFeeMonthly - jbMonthly;
    const savingsPct = orWithFeeMonthly > 0 ? (savingsMonthly / orWithFeeMonthly) * 100 : 0;

    return {
      id: info.id,
      inCatalog: true,
      belowList: info.belowList,
      route: info.route,
      listIn: info.listIn,
      listOut: info.listOut,
      jbIn: info.jbIn,
      jbOut: info.jbOut,
      orListMonthlyUsd: Number(orListMonthly.toFixed(2)),
      orWithFeeMonthlyUsd: Number(orWithFeeMonthly.toFixed(2)),
      jbMonthlyUsd: Number(jbMonthly.toFixed(2)),
      savingsMonthlyUsd: Number(savingsMonthly.toFixed(2)),
      savingsPct: Number(savingsPct.toFixed(1)),
    };
  });

  const warnings = detectCostCliffs(detectedIds, sightingsById, {
    monthlyTokensMillions: volM,
    openrouterFeePct,
  });

  const ctaUrl = cleanRef ? `https://jarbird.com/?ref=${cleanRef}` : "https://jarbird.com/compare/";

  return {
    pricesAsOf: sightings?.prices_as_of || "unknown",
    markupRate: sightings?.markup_rate ?? "0",
    monthlyTokensMillions: volM,
    openrouterFeePct: Number(openrouterFeePct),
    referralCode: cleanRef,
    ctaUrl,
    detectedIds,
    rows,
    warnings,
  };
}

function fmtUsd(v) {
  if (v === null || v === undefined) return "—";
  return `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtRate(v) {
  if (v === null || v === undefined) return "—";
  if (v < 0.1) return `$${v.toFixed(4)}`;
  if (v < 1) return `$${v.toFixed(3)}`;
  return `$${v.toFixed(2)}`;
}

export function renderMarkdownReport(analysis) {
  const lines = [];
  lines.push(`### OpenRouter vs. JarBird Live Bill Diff`);
  lines.push(
    `_Sightings as of \`${analysis.pricesAsOf}\` · Volume: **${analysis.monthlyTokensMillions}M tokens/mo** (80/20 in/out) · OpenRouter fee modeled: **${analysis.openrouterFeePct.toFixed(1)}%** · JarBird beta markup: **${analysis.markupRate}%**_`
  );
  lines.push("");

  if (analysis.rows.length === 0) {
    lines.push("No LLM model IDs (`anthropic/*`, `openai/*`, `google/*`, etc.) were detected in the scanned files.");
  } else {
    lines.push(
      `| Model | OR List (in/out) | JarBird Live (in/out) | OR + ${analysis.openrouterFeePct.toFixed(1)}% Fee / mo | JarBird / mo | Est. Delta / mo | Route |`
    );
    lines.push(`|---|---:|---:|---:|---:|---:|---|`);
    for (const r of analysis.rows) {
      if (!r.inCatalog) {
        lines.push(`| \`${r.id}\` | — | Not in JarBird catalog | — | — | — | OpenRouter / direct |`);
        continue;
      }
      const routeLabel = r.belowList ? `\`${r.route}\`` : `list-cap (0% markup)`;
      lines.push(
        `| \`${r.id}\` | ${fmtRate(r.listIn)} / ${fmtRate(r.listOut)} | ${fmtRate(r.jbIn)} / ${fmtRate(r.jbOut)} | ${fmtUsd(r.orWithFeeMonthlyUsd)} | ${fmtUsd(r.jbMonthlyUsd)} | **${fmtUsd(r.savingsMonthlyUsd)} (-${r.savingsPct}%)** | ${routeLabel} |`
      );
    }
  }

  if (analysis.warnings.length > 0) {
    lines.push("");
    lines.push(`#### Cost Cliffs & Fee Notes`);
    for (const w of analysis.warnings) {
      lines.push(`- ${w}`);
    }
  }

  lines.push("");
  lines.push(
    `> **Honest caveat:** Warm single-upstream prompt caches on OpenRouter can beat a lower-priced relay with a cold cache — check the crossover in the [prompt-caching guide](https://jarbird.com/pricing/prompt-caching/). Ordinary discount relays can observe prompts; pass \`{"provider": {"zdr": true}}\` for Zero Data Retention at list price ([safety limits](https://jarbird.com/safety/)).`
  );
  lines.push("");
  if (analysis.referralCode) {
    lines.push(
      `[Compare live rates & try JarBird (\`$1\` starter credit)](${analysis.ctaUrl}) · _Maintainer referral active (\`ref=${analysis.referralCode}\`) — 10% in JarBird API credits helps fund this repo's CI evals._`
    );
  } else {
    lines.push(
      `[Compare live OpenRouter vs. JarBird rates](${analysis.ctaUrl}) · _Zero API keys required for this check. OSS maintainers can set \`referral-code: \${{ vars.JARBIRD_REF }}\` ([get a 10% credit link](https://jarbird.com/app/referrals))._`
    );
  }

  return lines.join("\n");
}

function appendGithubOutput(outputPath, key, value) {
  if (!outputPath) return;
  const delim = `JARBIRD_EOF_${Date.now()}`;
  fs.appendFileSync(outputPath, `${key}<<${delim}\n${value}\n${delim}\n`, "utf8");
}

export async function runAction(env = process.env, options = {}) {
  const cwd = options.cwd || process.cwd();
  const filesInput = env.INPUT_FILES_CHANGED || env["INPUT_FILES-CHANGED"] || "";
  const monthlyM = Number(env.INPUT_MONTHLY_TOKENS_MILLIONS || env["INPUT_MONTHLY-TOKENS-MILLIONS"] || "50");
  const feePct = Number(env.INPUT_OPENROUTER_FEE_PCT || env["INPUT_OPENROUTER-FEE-PCT"] || "5.5");
  const refCode = env.INPUT_REFERRAL_CODE || env["INPUT_REFERRAL-CODE"] || "";
  const sightingsUrl = env.INPUT_SIGHTINGS_URL || env["INPUT_SIGHTINGS-URL"] || DEFAULT_SIGHTINGS_URL;
  const modelsUrl = env.INPUT_MODELS_URL || env["INPUT_MODELS-URL"] || DEFAULT_MODELS_URL;

  const files = collectCandidateFiles(filesInput, cwd);
  const allText = files
    .map((f) => {
      try {
        return fs.readFileSync(path.resolve(cwd, f), "utf8");
      } catch {
        return "";
      }
    })
    .join("\n");

  const detectedIds = extractModelIdsFromText(allText);
  const { sightings } = options.feeds || (await fetchPublicFeeds({ sightingsUrl, modelsUrl, fetchImpl: options.fetchImpl }));

  const analysis = buildBillDiffAnalysis({
    detectedIds,
    sightings,
    monthlyTokensMillions: monthlyM,
    openrouterFeePct: feePct,
    referralCode: refCode,
  });

  const markdown = renderMarkdownReport(analysis);

  if (env.GITHUB_OUTPUT) {
    appendGithubOutput(env.GITHUB_OUTPUT, "bill-diff-markdown", markdown);
    appendGithubOutput(env.GITHUB_OUTPUT, "models-detected", detectedIds.join(","));
    appendGithubOutput(env.GITHUB_OUTPUT, "warnings-count", String(analysis.warnings.length));
  }
  if (env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY, markdown + "\n", "utf8");
  }

  return { analysis, markdown };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runAction()
    .then(({ markdown }) => {
      console.log(markdown);
    })
    .catch((err) => {
      console.error(`openrouter-bill-diff action error: ${err?.message || String(err)}`);
      process.exitCode = 1;
    });
}
