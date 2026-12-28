#!/usr/bin/env node
/**
 * Daily Live Price-Tracker generator for Jarbird vs. OpenRouter spreads.
 * Fetches keyless public GET https://jarbird.com/api/v1/sightings and updates:
 *   1. LIVE-PRICES.md
 *   2. data/live-spreads.json (flat JSON feed for embeddable Shields.io badges)
 *   3. <!-- LIVE-SPREADS-START --> ... <!-- LIVE-SPREADS-END --> block in README.md
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SIGHTINGS_URL = "https://jarbird.com/api/v1/sightings";

export const FLAGSHIP_MODEL_IDS = [
  "anthropic/claude-opus-5.6",
  "anthropic/claude-sonnet-5.6",
  "anthropic/claude-opus-5.5",
  "anthropic/claude-sonnet-5.5",
  "openai/gpt-6.3-astra",
  "openai/gpt-6.1-sol",
  "openai/gpt-6-luna",
];

export const README_START_MARKER = "<!-- LIVE-SPREADS-START -->";
export const README_END_MARKER = "<!-- LIVE-SPREADS-END -->";

function toPerMillion(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return n * 1_000_000;
}

export function formatUsd(perMillion) {
  if (perMillion === null || !Number.isFinite(perMillion)) return "—";
  if (perMillion >= 1) return `$${perMillion.toFixed(2)}`;
  if (perMillion >= 0.01) return `$${perMillion.toFixed(3)}`;
  return `$${perMillion.toFixed(4)}`;
}

export function formatPct(pct) {
  if (!Number.isFinite(pct) || pct <= 0.05) return "0.0% (list-capped)";
  return `-${pct.toFixed(1)}%`;
}

/**
 * Compute whole-route lowest admitted bird (capped at OpenRouter list price * (1 + markup)).
 * Never mixes input from one bird with output from another. Ignores :batch SKUs and banned/quarantined birds.
 */
export function selectFlagshipRows(payload, modelIds = FLAGSHIP_MODEL_IDS) {
  const data = payload?.data ?? payload;
  if (!data || !Array.isArray(data.models)) {
    throw new Error("Invalid sightings payload: missing data.models array");
  }
  const pricesAsOf = String(data.prices_as_of ?? "");
  const markupRate = Number(data.markup_rate ?? 0);
  if (!Number.isFinite(markupRate) || markupRate < 0) {
    throw new Error(`Invalid markup_rate: ${data.markup_rate}`);
  }
  const mult = 1 + markupRate;

  const byId = new Map();
  for (const model of data.models) {
    if (!model?.id || String(model.id).endsWith(":batch")) continue;
    byId.set(model.id, model);
  }

  const rows = [];
  for (const id of modelIds) {
    const model = byId.get(id);
    if (!model || !model.list_pricing) continue;

    const listIn = toPerMillion(model.list_pricing.prompt);
    const listOut = toPerMillion(model.list_pricing.completion);
    if (listIn === null || listOut === null) continue;
    const listCacheRead = toPerMillion(model.list_pricing.input_cache_read);
    const listScore = (listIn + listOut) * mult;

    let bestBird = null;
    let bestIn = listIn * mult;
    let bestOut = listOut * mult;
    let bestCacheRead = listCacheRead !== null ? listCacheRead * mult : null;
    let bestScore = listScore;

    for (const bird of model.birds ?? []) {
      if (bird?.status !== "admitted" || !bird.pricing) continue;
      const bIn = toPerMillion(bird.pricing.prompt);
      const bOut = toPerMillion(bird.pricing.completion);
      if (bIn === null || bOut === null) continue;
      const billedIn = bIn * mult;
      const billedOut = bOut * mult;
      const score = billedIn + billedOut;
      if (score < bestScore - 1e-9) {
        bestScore = score;
        bestBird = String(bird.name);
        bestIn = billedIn;
        bestOut = billedOut;
        const bCr = toPerMillion(bird.pricing.input_cache_read);
        bestCacheRead = bCr !== null ? bCr * mult : null;
      }
    }

    const blendedList = listIn + listOut;
    const discountPct =
      blendedList > 0 && bestBird !== null
        ? Math.max(0, (1 - (bestIn + bestOut) / blendedList) * 100)
        : 0;

    rows.push({
      id,
      name: String(model.name ?? id),
      bestBird,
      listIn,
      listOut,
      listCacheRead,
      jarbirdIn: bestIn,
      jarbirdOut: bestOut,
      jarbirdCacheRead: bestCacheRead,
      discountPct: Number(discountPct.toFixed(1)),
    });
  }

  return {
    pricesAsOf,
    markupRatePct: Number((markupRate * 100).toFixed(2)),
    totalCatalogModels: data.models.filter((m) => m?.id && !String(m.id).endsWith(":batch")).length,
    rows,
  };
}

export function renderLivePricesMarkdown(summary) {
  const lines = [
    "# Live OpenRouter vs. Jarbird Model Spreads",
    "",
    `> **Snapshot:** \`${summary.pricesAsOf}\` · **Beta markup:** \`${summary.markupRatePct}%\` (capped at OpenRouter list) · **Feed:** [\`GET https://jarbird.com/api/v1/sightings\`](${SIGHTINGS_URL})`,
    "",
    "Automatically updated daily at `13:05 UTC` from Jarbird's keyless public sightings feed. Rates are USD per 1M tokens (`input / output`) for synchronous Chat Completions (`POST /api/v1/chat/completions`, excluding `:batch` SKUs). Whole-route selection uses the lowest `admitted` relay; if no admitted relay beats list price, billing caps at OpenRouter list.",
    "",
    "| Model | OpenRouter List (In / Out) | Jarbird Live (In / Out) | Savings vs. List | Cache Read (JB / OR) | Admitted Route |",
    "| --- | --- | --- | --- | --- | --- |",
  ];

  for (const r of summary.rows) {
    const orPair = `${formatUsd(r.listIn)} / ${formatUsd(r.listOut)}`;
    const jbPair = `${formatUsd(r.jarbirdIn)} / ${formatUsd(r.jarbirdOut)}`;
    const cachePair = `${formatUsd(r.jarbirdCacheRead)} / ${formatUsd(r.listCacheRead)}`;
    const route = r.bestBird ? `\`${r.bestBird}\`` : "List cap";
    lines.push(
      `| [\`${r.id}\`](https://jarbird.com/docs/models/${r.id}/) | ${orPair} | **${jbPair}** | **${formatPct(r.discountPct)}** | ${cachePair} | ${route} |`,
    );
  }

  lines.push(
    "",
    "## Routing, Privacy & Funding Notes",
    "",
    "- **Relay privacy & ZDR:** Ordinary discount relays can observe and may log prompts and responses. Pass `{\"provider\": {\"zdr\": true}}` to pin sensitive requests to OpenRouter Zero Data Retention only (billed at OpenRouter list price). See [jarbird.com/safety/](https://jarbird.com/safety/).",
    "- **Endpoint & failover:** Synchronous OpenAI-compatible `POST /api/v1/chat/completions` only (does not serve native `/v1/messages` or `/v1/responses`). Automatic relay failover runs up to 3 attempts **before streaming starts**.",
    "- **Funding:** `$1` free starter credit claimable within 7 days of signup (subject to review and a daily pool cap); prepaid USDC top-ups from `$1` minimum on Base, Polygon, or Arbitrum (`$10` minimum on Ethereum), `0%` deposit fee.",
    "- **Interactive calculator:** [jarbird.com/calculator/](https://jarbird.com/calculator/) · [jarbird.com/compare/](https://jarbird.com/compare/)",
    "",
  );
  return lines.join("\n");
}

export function renderReadmeBlock(summary) {
  const compactRows = summary.rows.slice(0, 6);
  const lines = [
    README_START_MARKER,
    `### Live Flagship Spreads (\`${summary.pricesAsOf}\`, \`${summary.markupRatePct}%\` beta markup)`,
    "",
    "| Model | OpenRouter List (In / Out) | Jarbird Live (In / Out) | Savings | Cache Read (JB / OR) |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const r of compactRows) {
    lines.push(
      `| [\`${r.id}\`](https://jarbird.com/docs/models/${r.id}/) | ${formatUsd(r.listIn)} / ${formatUsd(r.listOut)} | **${formatUsd(r.jarbirdIn)} / ${formatUsd(r.jarbirdOut)}** | **${formatPct(r.discountPct)}** | ${formatUsd(r.jarbirdCacheRead)} / ${formatUsd(r.listCacheRead)} |`,
    );
  }
  lines.push(
    "",
    "_Auto-updated daily at 13:05 UTC from [`GET https://jarbird.com/api/v1/sightings`](https://jarbird.com/api/v1/sightings). Full table in [`LIVE-PRICES.md`](./LIVE-PRICES.md). Ordinary relays may observe prompts; pass `{\"provider\": {\"zdr\": true}}` to pin sensitive traffic to OpenRouter ZDR ([safety](https://jarbird.com/safety/))._",
    README_END_MARKER,
  );
  return lines.join("\n");
}

export function renderLiveSpreadsJson(summary) {
  const byId = new Map(summary.rows.map((r) => [r.id, r]));
  const badgeText = (id) => {
    const r = byId.get(id);
    if (!r) return "unknown";
    if (r.discountPct <= 0.05) return `list cap (${formatUsd(r.listIn)}/${formatUsd(r.listOut)})`;
    return `-${r.discountPct.toFixed(1)}% (${formatUsd(r.jarbirdIn)}/${formatUsd(r.jarbirdOut)} vs ${formatUsd(r.listIn)}/${formatUsd(r.listOut)})`;
  };

  return (
    JSON.stringify(
      {
        prices_as_of: summary.pricesAsOf,
        markup_rate_pct: `${summary.markupRatePct}%`,
        source: SIGHTINGS_URL,
        badges: {
          claude_opus_5_6: badgeText("anthropic/claude-opus-5.6"),
          claude_sonnet_5_6: badgeText("anthropic/claude-sonnet-5.6"),
          gpt_6_3_astra: badgeText("openai/gpt-6.3-astra"),
          gpt_6_1_sol: badgeText("openai/gpt-6.1-sol"),
        },
        models: summary.rows,
      },
      null,
      2,
    ) + "\n"
  );
}

export function updateReadmeContent(readmeText, blockText) {
  const startIdx = readmeText.indexOf(README_START_MARKER);
  const endIdx = readmeText.indexOf(README_END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(
      `README.md must contain ${README_START_MARKER} and ${README_END_MARKER} markers`,
    );
  }
  return (
    readmeText.slice(0, startIdx) +
    blockText +
    readmeText.slice(endIdx + README_END_MARKER.length)
  );
}

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, "..");

  const res = await fetch(SIGHTINGS_URL, {
    headers: { Accept: "application/json", "User-Agent": "openrouter-vs-jarbird-live-updater/1.0" },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${SIGHTINGS_URL}: HTTP ${res.status}`);
  }
  const payload = await res.json();
  const summary = selectFlagshipRows(payload);
  if (summary.rows.length === 0) {
    throw new Error("No flagship models matched in sightings response");
  }

  fs.writeFileSync(path.join(repoRoot, "LIVE-PRICES.md"), renderLivePricesMarkdown(summary));
  fs.mkdirSync(path.join(repoRoot, "data"), { recursive: true });
  fs.writeFileSync(
    path.join(repoRoot, "data", "live-spreads.json"),
    renderLiveSpreadsJson(summary),
  );

  const readmePath = path.join(repoRoot, "README.md");
  const currentReadme = fs.readFileSync(readmePath, "utf8");
  if (currentReadme.includes(README_START_MARKER) && currentReadme.includes(README_END_MARKER)) {
    const updatedReadme = updateReadmeContent(currentReadme, renderReadmeBlock(summary));
    fs.writeFileSync(readmePath, updatedReadme);
  }

  console.log(
    `Updated LIVE-PRICES.md, data/live-spreads.json, and README.md (${summary.rows.length} flagship models as of ${summary.pricesAsOf})`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
