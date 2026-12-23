/**
 * Exact fixed-point decimal helpers (10^30 scale) for per-token USD rates,
 * OpenRouter CSV parsing, cache-aware bill diffing, and relay audit checks.
 */

export const OPENROUTER_RELOAD_FEE_RATE = 0.055;
export const PRIVACY_DISCLOSURE =
  "Relay privacy & ZDR notice: Ordinary discount relays can observe and may log prompts and responses. " +
  "Do not send private PII, production secrets, or confidential code to discount relays. " +
  'Pass {"provider": {"zdr": true}} to request Zero Data Retention routes (priced at list, off discount relays). ' +
  "Review https://jarbird.com/safety/ before routing live traffic.";

const SCALE_DIGITS = 30;
const SCALE = 10n ** BigInt(SCALE_DIGITS);
const ONE_MILLION = 1_000_000n;

/**
 * Parse a non-negative decimal string or number into BigInt scaled by 10^30.
 */
export function parseDecimal(value, fieldName = "rate") {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const str = typeof value === "number"
    ? (Number.isFinite(value) ? value.toFixed(18) : "")
    : String(value).trim();
  if (!str) return null;

  // Handle scientific notation (e.g. 2e-7) cleanly.
  const sciMatch = /^([+]?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(str);
  if (sciMatch) {
    const intPart = sciMatch[2];
    const fracPart = sciMatch[3] || "";
    const exp = Number.parseInt(sciMatch[4], 10);
    const digits = intPart + fracPart;
    const shift = exp - fracPart.length + SCALE_DIGITS;
    if (shift >= 0) {
      return BigInt(digits) * (10n ** BigInt(shift));
    }
    const drop = -shift;
    if (drop >= digits.length) return 0n;
    return BigInt(digits.slice(0, digits.length - drop));
  }

  const plainMatch = /^([+]?)(\d+)(?:\.(\d+))?$/.exec(str);
  if (!plainMatch) {
    throw new Error(`Invalid non-negative decimal for ${fieldName}: "${value}"`);
  }
  const intPart = plainMatch[2];
  const fracPart = (plainMatch[3] || "").slice(0, SCALE_DIGITS).padEnd(SCALE_DIGITS, "0");
  return BigInt(intPart) * SCALE + BigInt(fracPart);
}

/**
 * Convert a scaled BigInt (10^30) to a JS number for display/JSON summaries.
 */
export function scaledToNumber(scaled) {
  if (scaled === null || scaled === undefined) return null;
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(SCALE_DIGITS, "0").slice(0, 12);
  const num = Number(`${whole}.${frac}`);
  return neg ? -num : num;
}

/**
 * Format a scaled BigInt (10^30) as a fixed-decimal USD string.
 */
export function formatScaledUsd(scaled, decimals = 6) {
  if (scaled === null || scaled === undefined) return "N/A";
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  const divisor = 10n ** BigInt(SCALE_DIGITS - decimals);
  const rounded = (abs + divisor / 2n) / divisor;
  const factor = 10n ** BigInt(decimals);
  const whole = rounded / factor;
  const frac = (rounded % factor).toString().padStart(decimals, "0");
  return `${neg ? "-" : ""}$${whole.toString()}.${frac}`;
}

export function formatPer1M(scaledRate) {
  if (scaledRate === null || scaledRate === undefined) return "N/A";
  const per1M = scaledToNumber(scaledRate * ONE_MILLION);
  if (per1M === 0) return "$0.00";
  if (per1M < 0.1) return `$${per1M.toFixed(4)}`;
  if (per1M < 1) return `$${per1M.toFixed(3)}`;
  return `$${per1M.toFixed(2)}`;
}

export function applyReloadFee(scaledUsd, reloadFeeRate = OPENROUTER_RELOAD_FEE_RATE) {
  const feeScaled = parseDecimal(String(reloadFeeRate), "reload_fee_rate");
  return scaledUsd + (scaledUsd * feeScaled) / SCALE;
}

function normalizePricingVector(pricing) {
  if (!pricing || typeof pricing !== "object") return null;
  const prompt = parseDecimal(pricing.prompt, "prompt");
  const completion = parseDecimal(pricing.completion, "completion");
  if (prompt === null || completion === null) return null;
  const cacheRead = parseDecimal(pricing.input_cache_read, "input_cache_read");
  const cacheWrite = parseDecimal(pricing.input_cache_write, "input_cache_write");
  return { prompt, completion, cacheRead, cacheWrite };
}

/**
 * Evaluate a single model's list pricing and admitted relay routes.
 * Uses a 4:1 input:output blended rate (same convention as JarBird comparator)
 * to rank complete admitted offers without crossing mismatched vectors.
 */
export function evaluateModelOffers(sightingsModel, catalogMeta = null) {
  const listVec = normalizePricingVector(sightingsModel.list_pricing);
  const endpoints = catalogMeta?.endpoints || [];
  const isBatch =
    sightingsModel.id.endsWith(":batch") ||
    (endpoints.length > 0 && !endpoints.includes("/api/v1/chat/completions"));

  const admittedOffers = [];
  for (const bird of sightingsModel.birds || []) {
    if (bird.status !== "admitted" || !bird.pricing) continue;
    const vec = normalizePricingVector(bird.pricing);
    if (!vec) continue;
    admittedOffers.push({ name: bird.name, pricing: vec });
  }

  // Blended benchmark (4 input : 1 output) to rank complete routes
  const blended = (vec) => vec.prompt * 4n + vec.completion;
  const listBlended = listVec ? blended(listVec) : null;

  let bestOffer = null;
  for (const offer of admittedOffers) {
    if (!bestOffer || blended(offer.pricing) < blended(bestOffer.pricing)) {
      bestOffer = offer;
    }
  }

  const hasBelowListRoute = Boolean(
    !isBatch &&
      listVec &&
      bestOffer &&
      blended(bestOffer.pricing) < listBlended &&
      (bestOffer.pricing.prompt < listVec.prompt || bestOffer.pricing.completion < listVec.completion)
  );

  // Effective JarBird spot vector is capped at list price.
  const effectiveVec = hasBelowListRoute ? bestOffer.pricing : listVec;
  const effectiveRoute = hasBelowListRoute ? bestOffer.name : "openrouter_list_fallback";

  const pctGap = (jbVal, orVal) => {
    if (jbVal === null || orVal === null || orVal === 0n) return 0;
    const diff = Number(orVal - jbVal) / Number(orVal);
    return Number((diff * 100).toFixed(2));
  };

  return {
    id: sightingsModel.id,
    name: sightingsModel.name || catalogMeta?.name || sightingsModel.id,
    is_batch: isBatch,
    context_length: catalogMeta?.context_length ?? null,
    endpoints,
    admitted_bird_count: admittedOffers.length,
    admitted_offers: admittedOffers,
    has_below_list_route: hasBelowListRoute,
    best_route: effectiveRoute,
    list_pricing: listVec,
    spot_pricing: effectiveVec,
    input_discount_vs_list_pct: listVec && effectiveVec ? pctGap(effectiveVec.prompt, listVec.prompt) : 0,
    output_discount_vs_list_pct: listVec && effectiveVec ? pctGap(effectiveVec.completion, listVec.completion) : 0,
    blended_discount_vs_list_pct: listVec && effectiveVec ? pctGap(blended(effectiveVec), listBlended) : 0,
    has_long_context_overrides: Boolean(sightingsModel.list_pricing?.overrides?.length),
  };
}

/**
 * Tool 1: compare_model_prices(model?)
 */
export function compareModelPrices(sightings, modelsCatalog = [], options = {}) {
  const {
    model = null,
    includeBatch = false,
    reloadFeeRate = OPENROUTER_RELOAD_FEE_RATE,
  } = options;

  const catalogById = new Map((modelsCatalog || []).map((m) => [m.id, m]));
  const evaluated = (sightings.models || []).map((m) => evaluateModelOffers(m, catalogById.get(m.id)));
  const pool = includeBatch ? evaluated : evaluated.filter((m) => !m.is_batch);

  const query = model ? String(model).trim().toLowerCase() : null;
  let selected = pool;
  if (query) {
    const exact = evaluated.filter((m) => m.id.toLowerCase() === query);
    if (exact.length > 0) {
      selected = exact;
    } else {
      selected = pool.filter(
        (m) => m.id.toLowerCase().includes(query) || m.name.toLowerCase().includes(query)
      );
    }
  }

  const formatRow = (m) => {
    const listIn1M = m.list_pricing ? scaledToNumber(m.list_pricing.prompt * ONE_MILLION) : null;
    const listOut1M = m.list_pricing ? scaledToNumber(m.list_pricing.completion * ONE_MILLION) : null;
    const listCacheRead1M = m.list_pricing?.cacheRead !== null && m.list_pricing?.cacheRead !== undefined
      ? scaledToNumber(m.list_pricing.cacheRead * ONE_MILLION)
      : null;

    const orEffIn1M = m.list_pricing ? scaledToNumber(applyReloadFee(m.list_pricing.prompt, reloadFeeRate) * ONE_MILLION) : null;
    const orEffOut1M = m.list_pricing ? scaledToNumber(applyReloadFee(m.list_pricing.completion, reloadFeeRate) * ONE_MILLION) : null;

    const spotIn1M = m.spot_pricing ? scaledToNumber(m.spot_pricing.prompt * ONE_MILLION) : null;
    const spotOut1M = m.spot_pricing ? scaledToNumber(m.spot_pricing.completion * ONE_MILLION) : null;
    const spotCacheRead1M = m.spot_pricing?.cacheRead !== null && m.spot_pricing?.cacheRead !== undefined
      ? scaledToNumber(m.spot_pricing.cacheRead * ONE_MILLION)
      : null;

    const effectiveDiscountVsReloadPct =
      m.list_pricing && m.spot_pricing && m.list_pricing.prompt > 0n
        ? Number(
            (
              ((Number(applyReloadFee(m.list_pricing.prompt * 4n + m.list_pricing.completion, reloadFeeRate)) -
                Number(m.spot_pricing.prompt * 4n + m.spot_pricing.completion)) /
                Number(applyReloadFee(m.list_pricing.prompt * 4n + m.list_pricing.completion, reloadFeeRate))) *
              100
            ).toFixed(2)
          )
        : 0;

    return {
      id: m.id,
      name: m.name,
      is_batch: m.is_batch,
      has_below_list_route: m.has_below_list_route,
      best_route: m.best_route,
      admitted_bird_count: m.admitted_bird_count,
      openrouter_list_per_1m: {
        prompt: listIn1M,
        completion: listOut1M,
        cache_read: listCacheRead1M,
      },
      openrouter_with_reload_fee_per_1m: {
        reload_fee_rate: reloadFeeRate,
        prompt: orEffIn1M,
        completion: orEffOut1M,
      },
      jarbird_spot_per_1m: {
        prompt: spotIn1M,
        completion: spotOut1M,
        cache_read: spotCacheRead1M,
      },
      blended_gap_vs_list_pct: m.blended_discount_vs_list_pct,
      blended_gap_vs_openrouter_plus_fee_pct: effectiveDiscountVsReloadPct,
      note: m.is_batch
        ? "Batch SKU (:batch) — not served on synchronous /api/v1/chat/completions; no relay discount."
        : m.has_below_list_route
          ? `Below-list admitted relay (${m.best_route}) available for non-PII traffic; ZDR requests (provider.zdr: true) pay list price.`
          : "No below-list admitted relay route right now — JarBird routes at OpenRouter list price (capped at list, 0% markup).",
    };
  };

  const formatted = selected
    .map(formatRow)
    .sort((a, b) => {
      if (a.has_below_list_route !== b.has_below_list_route) {
        return a.has_below_list_route ? -1 : 1;
      }
      return b.blended_gap_vs_list_pct - a.blended_gap_vs_list_pct;
    });

  const discounted = formatted.filter((m) => m.has_below_list_route);
  const atListOnly = formatted.filter((m) => !m.has_below_list_route);

  return {
    prices_as_of: sightings.prices_as_of,
    markup_rate: sightings.markup_rate,
    reload_fee_rate: reloadFeeRate,
    query: model || null,
    summary: {
      total_matched: formatted.length,
      below_list_count: discounted.length,
      at_list_or_no_discount_count: atListOnly.length,
    },
    models: formatted,
    list_only_model_ids: atListOnly.map((m) => m.id),
    disclosure: PRIVACY_DISCLOSURE,
  };
}

/**
 * RFC-4180-compatible CSV parser (no dependencies).
 */
export function parseCsv(csvText) {
  const text = String(csvText || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim() !== ""));
  if (nonEmpty.length < 2) {
    throw new Error("CSV must include a header row and at least one data row.");
  }

  const headers = nonEmpty[0].map((h) => h.trim().toLowerCase());
  const records = [];
  for (let i = 1; i < nonEmpty.length; i += 1) {
    const values = nonEmpty[i];
    const obj = {};
    for (let c = 0; c < headers.length; c += 1) {
      obj[headers[c]] = (values[c] ?? "").trim();
    }
    records.push(obj);
  }
  return records;
}

function parseIntField(value, fallback = 0, name = "tokens") {
  if (value === undefined || value === null || value === "") return fallback;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) {
    throw new Error(`Expected a non-negative integer for ${name}, got "${value}".`);
  }
  return num;
}

function parseBoolField(value) {
  if (typeof value === "boolean") return value;
  const s = String(value || "").trim().toLowerCase();
  return s === "true" || s === "1" || s === "yes" || s === "y";
}

function normalizeUsageItems(csvOrItems) {
  let rawItems;
  if (typeof csvOrItems === "string") {
    const trimmed = csvOrItems.trim();
    if (trimmed.startsWith("[")) {
      rawItems = JSON.parse(trimmed);
    } else {
      rawItems = parseCsv(trimmed);
    }
  } else if (Array.isArray(csvOrItems)) {
    rawItems = csvOrItems;
  } else {
    throw new Error("Provide either an OpenRouter activity CSV string or a JSON array of usage items.");
  }

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error("No usage rows provided.");
  }

  return rawItems.map((raw, idx) => {
    const rowNum = idx + 1;
    const model = String(
      raw.model || raw.model_id || raw.model_permaslug || raw.canonical_slug || ""
    ).trim();
    if (!model) {
      throw new Error(`Row ${rowNum}: missing "model" field.`);
    }
    const promptTokens = parseIntField(
      raw.prompt_tokens ?? raw.tokens_prompt ?? raw.input_tokens,
      0,
      `row ${rowNum} prompt_tokens`
    );
    const cachedTokens = parseIntField(
      raw.cached_tokens ?? raw.tokens_cached ?? raw.cache_read_tokens ?? raw.input_cache_read_tokens,
      0,
      `row ${rowNum} cached_tokens`
    );
    const cacheWriteTokens = parseIntField(
      raw.cache_write_tokens ?? raw.cache_write_tokens_5m ?? raw.tokens_cache_write,
      0,
      `row ${rowNum} cache_write_tokens`
    );
    const completionTokens = parseIntField(
      raw.completion_tokens ?? raw.tokens_completion ?? raw.output_tokens,
      0,
      `row ${rowNum} completion_tokens`
    );
    if (cachedTokens + cacheWriteTokens > promptTokens) {
      throw new Error(
        `Row ${rowNum} (${model}): cached_tokens (${cachedTokens}) + cache_write_tokens (${cacheWriteTokens}) exceeds prompt_tokens (${promptTokens}).`
      );
    }
    const recordedUsdRaw = raw.recorded_usd ?? raw.cost_total ?? raw.usage ?? null;
    const recordedUsd =
      recordedUsdRaw !== null && recordedUsdRaw !== "" && recordedUsdRaw !== undefined
        ? parseDecimal(String(recordedUsdRaw), `row ${rowNum} recorded_usd`)
        : null;
    const zdr = parseBoolField(raw.zdr ?? raw.is_zdr ?? raw.sensitive ?? false);

    return {
      row: rowNum,
      model,
      prompt_tokens: promptTokens,
      cached_tokens: cachedTokens,
      cache_write_tokens: cacheWriteTokens,
      completion_tokens: completionTokens,
      recorded_usd: recordedUsd,
      zdr,
    };
  });
}

function priceVectorOnMix(vec, uncachedPrompt, cachedRead, cacheWrite, completion) {
  let total = BigInt(uncachedPrompt) * vec.prompt + BigInt(completion) * vec.completion;
  if (cachedRead > 0) {
    const readRate = vec.cacheRead ?? vec.prompt;
    total += BigInt(cachedRead) * readRate;
  }
  if (cacheWrite > 0) {
    const writeRate = vec.cacheWrite ?? vec.prompt;
    total += BigInt(cacheWrite) * writeRate;
  }
  return total;
}

/**
 * Tool 2: diff_openrouter_bill(csv_or_items, options?)
 */
export function diffOpenRouterBill(sightings, modelsCatalog = [], options = {}) {
  const {
    csv_or_items: csvOrItems,
    zdr_share: zdrShareRaw = 0,
    reload_fee_rate: reloadFeeRate = OPENROUTER_RELOAD_FEE_RATE,
  } = options;

  const zdrShare = Number(zdrShareRaw ?? 0);
  if (!Number.isFinite(zdrShare) || zdrShare < 0 || zdrShare > 1) {
    throw new Error("zdr_share must be a number between 0 and 1 (e.g. 0.2 for 20% ZDR traffic).");
  }

  const items = normalizeUsageItems(csvOrItems);
  const catalogById = new Map((modelsCatalog || []).map((m) => [m.id, m]));
  const modelsById = new Map();
  const slugToId = new Map();

  for (const m of sightings.models || []) {
    const meta = catalogById.get(m.id);
    const ev = evaluateModelOffers(m, meta);
    modelsById.set(m.id.toLowerCase(), ev);
    if (meta?.canonical_slug) {
      slugToId.set(meta.canonical_slug.toLowerCase(), m.id.toLowerCase());
    }
  }

  const perModel = new Map();
  const unpriced = [];
  let totalList = 0n;
  let totalJarbirdPureSpot = 0n;
  let totalJarbirdWithZdr = 0n;
  let totalZdrListPortion = 0n;
  let totalRelayPortion = 0n;
  let totalRecorded = 0n;
  let recordedRowCount = 0;

  const zdrScaled = parseDecimal(String(zdrShare), "zdr_share");

  for (const item of items) {
    const key = item.model.toLowerCase();
    const resolvedKey = modelsById.has(key) ? key : slugToId.get(key);
    const modelEval = resolvedKey ? modelsById.get(resolvedKey) : null;

    if (!modelEval || !modelEval.list_pricing || modelEval.is_batch) {
      unpriced.push({
        row: item.row,
        model: item.model,
        reason: !modelEval
          ? "Model ID not found in JarBird live sightings catalogue."
          : modelEval.is_batch
            ? "Batch SKU (:batch) excluded from synchronous chat diff."
            : "Missing list_pricing in live sightings.",
      });
      continue;
    }

    const uncachedPrompt = item.prompt_tokens - item.cached_tokens - item.cache_write_tokens;
    const listCost = priceVectorOnMix(
      modelEval.list_pricing,
      uncachedPrompt,
      item.cached_tokens,
      item.cache_write_tokens,
      item.completion_tokens
    );

    // Pick lowest qualifying admitted offer that supports cache_read/cache_write if used; capped at listCost.
    let bestCost = listCost;
    let bestRoute = "openrouter_list_fallback";
    for (const offer of modelEval.admitted_offers) {
      if (item.cached_tokens > 0 && offer.pricing.cacheRead === null) continue;
      if (item.cache_write_tokens > 0 && offer.pricing.cacheWrite === null) continue;
      const offerCost = priceVectorOnMix(
        offer.pricing,
        uncachedPrompt,
        item.cached_tokens,
        item.cache_write_tokens,
        item.completion_tokens
      );
      if (offerCost < bestCost) {
        bestCost = offerCost;
        bestRoute = offer.name;
      }
    }

    // ZDR split: if row is explicitly flagged zdr=true, 100% of that row pays list price.
    // Otherwise apply global zdr_share proportion.
    let zdrPortion;
    let relayPortion;
    if (item.zdr) {
      zdrPortion = listCost;
      relayPortion = 0n;
    } else if (zdrShare > 0) {
      zdrPortion = (listCost * zdrScaled) / SCALE;
      relayPortion = (bestCost * (SCALE - zdrScaled)) / SCALE;
    } else {
      zdrPortion = 0n;
      relayPortion = bestCost;
    }
    const effectiveJarbirdCost = zdrPortion + relayPortion;

    totalList += listCost;
    totalJarbirdPureSpot += bestCost;
    totalJarbirdWithZdr += effectiveJarbirdCost;
    totalZdrListPortion += zdrPortion;
    totalRelayPortion += relayPortion;
    if (item.recorded_usd !== null) {
      totalRecorded += item.recorded_usd;
      recordedRowCount += 1;
    }

    const agg = perModel.get(modelEval.id) || {
      model: modelEval.id,
      rows: 0,
      zdr_rows: 0,
      prompt_tokens: 0,
      cached_tokens: 0,
      cache_write_tokens: 0,
      completion_tokens: 0,
      routes_used: new Set(),
      has_below_list_route: modelEval.has_below_list_route,
      baseline_list_usd: 0n,
      jarbird_billed_usd: 0n,
      zdr_list_usd: 0n,
      relay_spot_usd: 0n,
    };

    agg.rows += 1;
    if (item.zdr) agg.zdr_rows += 1;
    agg.prompt_tokens += item.prompt_tokens;
    agg.cached_tokens += item.cached_tokens;
    agg.cache_write_tokens += item.cache_write_tokens;
    agg.completion_tokens += item.completion_tokens;
    agg.routes_used.add(item.zdr ? "zdr_list" : bestRoute);
    agg.baseline_list_usd += listCost;
    agg.jarbird_billed_usd += effectiveJarbirdCost;
    agg.zdr_list_usd += zdrPortion;
    agg.relay_spot_usd += relayPortion;
    perModel.set(modelEval.id, agg);
  }

  const totalOpenRouterWithFee = applyReloadFee(totalList, reloadFeeRate);
  const savingsVsList = totalList - totalJarbirdWithZdr;
  const savingsVsOrPlusFee = totalOpenRouterWithFee - totalJarbirdWithZdr;

  const pct = (num, den) =>
    den > 0n ? Number(((Number(num) / Number(den)) * 100).toFixed(2)) : 0;

  const itemized = Array.from(perModel.values()).map((agg) => {
    const orWithFee = applyReloadFee(agg.baseline_list_usd, reloadFeeRate);
    const savedList = agg.baseline_list_usd - agg.jarbird_billed_usd;
    const savedWithFee = orWithFee - agg.jarbird_billed_usd;
    return {
      model: agg.model,
      rows: agg.rows,
      zdr_rows: agg.zdr_rows,
      tokens: {
        prompt: agg.prompt_tokens,
        cached_read: agg.cached_tokens,
        cache_write: agg.cache_write_tokens,
        completion: agg.completion_tokens,
      },
      routes: Array.from(agg.routes_used).sort(),
      has_below_list_route: agg.has_below_list_route,
      openrouter_list_usd: scaledToNumber(agg.baseline_list_usd),
      openrouter_with_reload_fee_usd: scaledToNumber(orWithFee),
      jarbird_estimated_usd: scaledToNumber(agg.jarbird_billed_usd),
      zdr_list_portion_usd: scaledToNumber(agg.zdr_list_usd),
      discount_relay_portion_usd: scaledToNumber(agg.relay_spot_usd),
      delta_vs_list_usd: scaledToNumber(savedList),
      delta_vs_list_pct: pct(savedList, agg.baseline_list_usd),
      delta_vs_openrouter_plus_fee_usd: scaledToNumber(savedWithFee),
      delta_vs_openrouter_plus_fee_pct: pct(savedWithFee, orWithFee),
    };
  });

  return {
    prices_as_of: sightings.prices_as_of,
    markup_rate: sightings.markup_rate,
    reload_fee_rate: reloadFeeRate,
    zdr_share: zdrShare,
    priced_rows: items.length - unpriced.length,
    unpriced_rows: unpriced,
    totals: {
      openrouter_list_usd: scaledToNumber(totalList),
      openrouter_with_reload_fee_usd: scaledToNumber(totalOpenRouterWithFee),
      jarbird_pure_spot_usd: scaledToNumber(totalJarbirdPureSpot),
      jarbird_with_zdr_split_usd: scaledToNumber(totalJarbirdWithZdr),
      zdr_list_portion_usd: scaledToNumber(totalZdrListPortion),
      discount_relay_portion_usd: scaledToNumber(totalRelayPortion),
      recorded_csv_usd: recordedRowCount > 0 ? scaledToNumber(totalRecorded) : null,
      savings_vs_list_usd: scaledToNumber(savingsVsList),
      savings_vs_list_pct: pct(savingsVsList, totalList),
      savings_vs_openrouter_plus_fee_usd: scaledToNumber(savingsVsOrPlusFee),
      savings_vs_openrouter_plus_fee_pct: pct(savingsVsOrPlusFee, totalOpenRouterWithFee),
    },
    itemized,
    caveats: [
      "Estimates use the live JarBird sightings snapshot assuming identical cache-hit counts across providers.",
      "Long-context pricing overrides, web_search fees, and 1h cache writes are excluded unless itemized separately.",
      "Spot relay availability and rates change over time; if no below-list relay qualifies, JarBird caps billing at OpenRouter list price.",
      PRIVACY_DISCLOSURE,
    ],
  };
}

/**
 * Tool 3: check_relay_audit_status(model?)
 */
export function checkRelayAuditStatus(sightings, options = {}) {
  const { model = null } = options;
  const birdAuditMap = new Map();
  const statusCounts = { admitted: 0, quarantined: 0, banned: 0 };

  const globalBirds = (sightings.birds || []).map((b) => {
    birdAuditMap.set(b.name, b);
    if (b.status in statusCounts) {
      statusCounts[b.status] += 1;
    } else {
      statusCounts[b.status] = (statusCounts[b.status] || 0) + 1;
    }
    return {
      name: b.name,
      status: b.status,
      last_audit_at: b.last_audit_at || null,
    };
  });

  if (!model) {
    return {
      prices_as_of: sightings.prices_as_of,
      markup_rate: sightings.markup_rate,
      bird_status_counts: statusCounts,
      birds: globalBirds,
      model_report: null,
      disclosure: PRIVACY_DISCLOSURE,
    };
  }

  const query = String(model).trim().toLowerCase();
  const matches = (sightings.models || []).filter(
    (m) => m.id.toLowerCase() === query || m.id.toLowerCase().includes(query)
  );
  const exact = matches.find((m) => m.id.toLowerCase() === query);
  const chosen = exact ? [exact] : matches;

  const modelReports = chosen.map((m) => {
    const listVec = normalizePricingVector(m.list_pricing);
    const routes = (m.birds || []).map((b) => {
      const globalInfo = birdAuditMap.get(b.name);
      const vec = b.pricing ? normalizePricingVector(b.pricing) : null;
      const isBelowList = Boolean(
        b.status === "admitted" &&
          vec &&
          listVec &&
          (vec.prompt < listVec.prompt || vec.completion < listVec.completion)
      );
      return {
        bird: b.name,
        status: b.status,
        last_audit_at: globalInfo?.last_audit_at || null,
        has_live_quote: Boolean(vec),
        is_below_list: isBelowList,
        pricing_per_1m: vec
          ? {
              prompt: scaledToNumber(vec.prompt * ONE_MILLION),
              completion: scaledToNumber(vec.completion * ONE_MILLION),
              cache_read: vec.cacheRead !== null ? scaledToNumber(vec.cacheRead * ONE_MILLION) : null,
            }
          : null,
      };
    });

    const admitted = routes.filter((r) => r.status === "admitted");
    const belowListAdmitted = admitted.filter((r) => r.is_below_list);
    return {
      model: m.id,
      name: m.name || m.id,
      admitted_route_count: admitted.length,
      below_list_admitted_count: belowListAdmitted.length,
      quarantined_route_count: routes.filter((r) => r.status === "quarantined").length,
      banned_route_count: routes.filter((r) => r.status === "banned").length,
      routes,
    };
  });

  return {
    prices_as_of: sightings.prices_as_of,
    markup_rate: sightings.markup_rate,
    query: model,
    bird_status_counts: statusCounts,
    birds: globalBirds,
    models: modelReports,
    disclosure: PRIVACY_DISCLOSURE,
  };
}
