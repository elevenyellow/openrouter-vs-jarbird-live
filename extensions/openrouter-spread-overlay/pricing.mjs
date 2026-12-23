/**
 * Pure pricing & URL helper for the OpenRouter Spread Overlay extension.
 * Shared between content.js (browser) and test.mjs (Node unit tests).
 */

export const CACHE_TTL_MS = 15 * 60 * 1000;
export const DEFAULT_FEE_PCT = 5.5;
export const SIGHTINGS_URL = "https://jarbird.com/api/v1/sightings";
export const MODELS_URL = "https://jarbird.com/api/v1/models?limit=1000";

const REF_CODE_RE = /^[a-z0-9]{8,16}$/;
const MODEL_ID_RE = /^[a-z0-9-]+\/[a-z0-9][a-z0-9._-]{1,64}$/;

export function sanitizeReferralCode(raw) {
  const cleaned = String(raw || "").trim().toLowerCase();
  return REF_CODE_RE.test(cleaned) ? cleaned : "";
}

export function extractModelIdFromHref(href) {
  try {
    const u = new URL(href, "https://openrouter.ai");
    if (u.hostname !== "openrouter.ai") return null;
    const parts = u.pathname.replace(/^\/+|\/+$/g, "").split("/");
    // Matches /models/<vendor>/<slug> or /<vendor>/<slug>
    if (parts.length === 3 && parts[0] === "models") {
      const id = `${parts[1]}/${parts[2]}`.toLowerCase();
      return MODEL_ID_RE.test(id) ? id : null;
    }
    if (parts.length === 2 && !["docs", "keys", "credits", "activity", "settings", "rankings", "apps", "providers"].includes(parts[0])) {
      const id = `${parts[0]}/${parts[1]}`.toLowerCase();
      return MODEL_ID_RE.test(id) ? id : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildJarbirdModelUrl(modelId, referralCode = "") {
  const cleanId = String(modelId || "").trim().toLowerCase();
  if (!MODEL_ID_RE.test(cleanId)) return "https://jarbird.com/compare/";
  const base = `https://jarbird.com/docs/models/${cleanId}/`;
  const ref = sanitizeReferralCode(referralCode);
  return ref ? `${base}?ref=${ref}` : base;
}

export function indexSightings(sightingsData, feePct = DEFAULT_FEE_PCT) {
  const data = sightingsData?.data ?? sightingsData;
  const feeMult = 1 + (Number.isFinite(Number(feePct)) ? Number(feePct) : DEFAULT_FEE_PCT) / 100;
  const map = new Map();

  for (const m of data?.models || []) {
    const id = String(m?.id || "").toLowerCase();
    if (!id || id.endsWith(":batch")) continue;
    const lp = m.list_pricing;
    if (!lp || lp.prompt == null || lp.completion == null) continue;

    const listIn = Number(lp.prompt) * 1e6;
    const listOut = Number(lp.completion) * 1e6;
    const listBlended = listIn * 0.8 + listOut * 0.2;

    let best = { route: "list", inPer1M: listIn, outPer1M: listOut, blended: listBlended, belowList: false };
    for (const bird of m.birds || []) {
      if (bird.status !== "admitted" || !bird.pricing) continue;
      if (bird.pricing.prompt == null || bird.pricing.completion == null) continue;
      const bIn = Number(bird.pricing.prompt) * 1e6;
      const bOut = Number(bird.pricing.completion) * 1e6;
      const bBlended = bIn * 0.8 + bOut * 0.2;
      if (bBlended < best.blended && (bIn < listIn || bOut < listOut)) {
        best = { route: bird.name, inPer1M: bIn, outPer1M: bOut, blended: bBlended, belowList: true };
      }
    }

    const orFeeBlended = listBlended * feeMult;
    const savedVsListPct = listBlended > 0 ? ((listBlended - best.blended) / listBlended) * 100 : 0;
    const savedVsFeePct = orFeeBlended > 0 ? ((orFeeBlended - best.blended) / orFeeBlended) * 100 : 0;

    map.set(id, {
      id,
      listInPer1M: listIn,
      listOutPer1M: listOut,
      orFeeInPer1M: listIn * feeMult,
      orFeeOutPer1M: listOut * feeMult,
      jbInPer1M: best.inPer1M,
      jbOutPer1M: best.outPer1M,
      hasBelowListRoute: best.belowList,
      bestRoute: best.route,
      savedVsListPct: Number(savedVsListPct.toFixed(1)),
      savedVsFeePct: Number(savedVsFeePct.toFixed(1)),
      feePct: Number(feePct),
    });
  }
  return map;
}

function fmt(v) {
  if (v < 0.1) return `$${v.toFixed(4)}`;
  if (v < 1) return `$${v.toFixed(3)}`;
  return `$${v.toFixed(2)}`;
}

export function formatOverlayPill(entry) {
  if (!entry) return "";
  const ratePair = `${fmt(entry.jbInPer1M)}/${fmt(entry.jbOutPer1M)}`;
  if (entry.hasBelowListRoute) {
    return `JarBird ${ratePair} (-${entry.savedVsFeePct}% vs OR+${entry.feePct}%)`;
  }
  return `JarBird ${ratePair} (list cap · 0% markup)`;
}
