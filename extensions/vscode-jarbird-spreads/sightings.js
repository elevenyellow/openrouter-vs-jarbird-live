"use strict";

const JARBIRD_BASE_URL = "https://jarbird.com/api/v1";
const JARBIRD_SIGHTINGS_URL = `${JARBIRD_BASE_URL}/sightings`;
const JARBIRD_PRICING_URL = "https://jarbird.com/pricing/";
const JARBIRD_SAFETY_URL = "https://jarbird.com/safety/";
const USER_AGENT = "vscode-jarbird-live-spreads/0.1.0 (+https://github.com/elevenyellow/openrouter-vs-jarbird-live)";

const CLAUDE_56_PRIORITY = [
  { id: "anthropic/claude-opus-5.6", shortLabel: "Opus 5.6" },
  { id: "anthropic/claude-sonnet-5.6", shortLabel: "Sonnet 5.6" },
  { id: "anthropic/claude-opus-5.5", shortLabel: "Opus 5.5" },
  { id: "anthropic/claude-sonnet-5.5", shortLabel: "Sonnet 5.5" },
];

function toPerMillion(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n * 1e6 : null;
}

function formatRate(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  if (val === 0) return "$0.00";
  if (val < 1) return `$${val.toFixed(3)}`;
  return `$${val.toFixed(2)}`;
}

function formatPct(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  if (Math.abs(val) < 0.05) return "0%";
  const rounded = Math.round(Math.abs(val));
  return val > 0 ? `-${rounded}%` : `+${rounded}%`;
}

function parseSightings(payload) {
  const data = payload && payload.data ? payload.data : payload;
  if (!data || !Array.isArray(data.models)) {
    throw new Error("Invalid sightings payload: missing data.models array");
  }

  const batchByBase = new Map();
  for (const m of data.models) {
    if (typeof m.id === "string" && m.id.endsWith(":batch") && m.list_pricing) {
      batchByBase.set(m.id.slice(0, -6), m.list_pricing);
    }
  }

  const rows = [];
  for (const m of data.models) {
    if (typeof m.id !== "string" || m.id.endsWith(":batch")) continue;
    const lp = m.list_pricing || {};
    const listIn = toPerMillion(lp.prompt) ?? 0;
    const listOut = toPerMillion(lp.completion) ?? 0;
    const listCacheRead = toPerMillion(lp.input_cache_read);
    const listCacheWrite = toPerMillion(lp.input_cache_write);

    const batchLp = batchByBase.get(m.id) || null;
    const batchIn = batchLp ? toPerMillion(batchLp.prompt) : null;
    const batchOut = batchLp ? toPerMillion(batchLp.completion) : null;

    const admitted = Array.isArray(m.birds)
      ? m.birds.filter((b) => b && b.status === "admitted" && b.pricing && toPerMillion(b.pricing.prompt) !== null)
      : [];

    let bestBird = null;
    let bestIn = Number.POSITIVE_INFINITY;
    for (const b of admitted) {
      const p = toPerMillion(b.pricing.prompt);
      if (p !== null && p < bestIn) {
        bestIn = p;
        bestBird = b;
      }
    }

    const rawSpotIn = bestBird ? toPerMillion(bestBird.pricing.prompt) : listIn;
    const rawSpotOut = bestBird ? toPerMillion(bestBird.pricing.completion) : listOut;
    const rawSpotCacheRead = bestBird ? toPerMillion(bestBird.pricing.input_cache_read) : listCacheRead;
    const rawSpotCacheWrite = bestBird ? toPerMillion(bestBird.pricing.input_cache_write) : listCacheWrite;

    // Jarbird caps billing at OpenRouter list prices (0% beta markup).
    const spotIn = listIn > 0 && rawSpotIn !== null ? Math.min(rawSpotIn, listIn) : (rawSpotIn ?? listIn);
    const spotOut = listOut > 0 && rawSpotOut !== null ? Math.min(rawSpotOut, listOut) : (rawSpotOut ?? listOut);
    const spotCacheRead =
      rawSpotCacheRead !== null && listCacheRead !== null
        ? Math.min(rawSpotCacheRead, listCacheRead)
        : (rawSpotCacheRead ?? listCacheRead);
    const spotCacheWrite =
      rawSpotCacheWrite !== null && listCacheWrite !== null
        ? Math.min(rawSpotCacheWrite, listCacheWrite)
        : (rawSpotCacheWrite ?? listCacheWrite);

    const hasDiscount = Boolean(bestBird && listIn > 0 && spotIn < listIn - 1e-9);
    const discountVsListPct = listIn > 0 ? ((listIn - spotIn) / listIn) * 100 : 0;
    const discountVsBatchPct = batchIn !== null && batchIn > 0 ? ((batchIn - spotIn) / batchIn) * 100 : null;

    rows.push({
      id: m.id,
      name: m.name || m.id,
      listIn,
      listOut,
      listCacheRead,
      listCacheWrite,
      batchIn,
      batchOut,
      spotIn,
      spotOut,
      spotCacheRead,
      spotCacheWrite,
      bestBird: hasDiscount && bestBird ? bestBird.name : null,
      hasDiscount,
      discountVsListPct,
      discountVsBatchPct,
    });
  }

  rows.sort((a, b) => b.discountVsListPct - a.discountVsListPct || a.id.localeCompare(b.id));

  return {
    pricesAsOf: String(data.prices_as_of || ""),
    markupRate: Number(data.markup_rate || 0),
    rows,
  };
}

function formatStatusBarLabel(parsed) {
  if (!parsed || !Array.isArray(parsed.rows) || parsed.rows.length === 0) {
    return { text: "$(pulse) Jarbird: Live Spreads", tooltip: "Click to view live OpenRouter vs. Jarbird model spreads" };
  }

  const byId = new Map(parsed.rows.map((r) => [r.id, r]));
  let picked = null;
  let pickedShort = null;

  // Pick the highest-discount Claude 5.6 model (preferring Opus 5.6 on tie)
  const claude56 = CLAUDE_56_PRIORITY.slice(0, 2)
    .map((entry) => ({ entry, row: byId.get(entry.id) }))
    .filter((item) => item.row && item.row.hasDiscount)
    .sort((a, b) => b.row.discountVsListPct - a.row.discountVsListPct);

  if (claude56.length > 0) {
    picked = claude56[0].row;
    pickedShort = claude56[0].entry.shortLabel;
  } else {
    for (const entry of CLAUDE_56_PRIORITY) {
      const row = byId.get(entry.id);
      if (row && row.hasDiscount) {
        picked = row;
        pickedShort = entry.shortLabel;
        break;
      }
    }
  }

  if (!picked) {
    const top = parsed.rows.find((r) => r.hasDiscount) || parsed.rows[0];
    picked = top;
    pickedShort = top.id.split("/").pop() || top.id;
  }

  const pct = picked.hasDiscount ? formatPct(picked.discountVsListPct) : "list-cap";
  const text = `$(pulse) Jarbird: ${pickedShort} ${pct}`;
  const tooltip = [
    `Jarbird Live Spreads (${parsed.pricesAsOf || "live"})`,
    `${picked.id}: ${formatRate(picked.spotIn)}/${formatRate(picked.spotOut)} vs OR ${formatRate(picked.listIn)}/${formatRate(picked.listOut)} (${pct})`,
    "Click to inspect all live models & cache rates. Zero API keys required.",
  ].join("\n");

  return { text, tooltip };
}

function buildQuickPickItems(parsed) {
  return (parsed?.rows || []).map((row) => {
    const spread = row.hasDiscount ? `${formatPct(row.discountVsListPct)} via ${row.bestBird}` : "list-capped (0% markup)";
    const batchPart =
      row.batchIn !== null && row.batchOut !== null && row.discountVsBatchPct !== null
        ? ` | OR :batch ${formatRate(row.batchIn)}/${formatRate(row.batchOut)} (${formatPct(row.discountVsBatchPct)})`
        : "";
    const cachePart =
      row.spotCacheRead !== null
        ? ` | Cache read ${formatRate(row.spotCacheRead)} vs ${formatRate(row.listCacheRead)}`
        : "";
    return {
      label: row.id,
      description: `${formatRate(row.spotIn)}/${formatRate(row.spotOut)} vs OR ${formatRate(row.listIn)}/${formatRate(row.listOut)} (${spread})`,
      detail: `0% beta markup${batchPart}${cachePart}`,
      row,
    };
  });
}

async function fetchLiveSightings(fetchImpl = globalThis.fetch, url = JARBIRD_SIGHTINGS_URL) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const resp = await fetchImpl(url, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} fetching Jarbird sightings`);
    }
    const json = await resp.json();
    return parseSightings(json);
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  JARBIRD_BASE_URL,
  JARBIRD_PRICING_URL,
  JARBIRD_SAFETY_URL,
  JARBIRD_SIGHTINGS_URL,
  buildQuickPickItems,
  fetchLiveSightings,
  formatPct,
  formatRate,
  formatStatusBarLabel,
  parseSightings,
};
