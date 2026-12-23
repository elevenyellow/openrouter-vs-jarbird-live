import { DEFAULT_FEE_PCT, SIGHTINGS_URL, sanitizeReferralCode } from "./pricing.mjs";

const api = typeof browser !== "undefined" ? browser : chrome;
const feeEl = document.getElementById("fee");
const refEl = document.getElementById("ref");
const statusEl = document.getElementById("status");

async function loadState() {
  const stored = await api.storage.local.get(["jbCache", "jbRefCode", "jbFeePct"]);
  feeEl.value = String(stored.jbFeePct ?? DEFAULT_FEE_PCT);
  refEl.value = stored.jbRefCode || "";
  if (stored.jbCache?.sightings?.data?.prices_as_of) {
    statusEl.textContent = `Cached feed: ${stored.jbCache.sightings.data.prices_as_of}`;
  } else {
    statusEl.textContent = "No cached sightings yet (loads on openrouter.ai/models).";
  }
}

document.getElementById("save").addEventListener("click", async () => {
  const rawRef = refEl.value.trim();
  const cleanRef = sanitizeReferralCode(rawRef);
  if (rawRef && !cleanRef) {
    statusEl.textContent = "Referral code must be 8–16 lowercase alphanumeric characters.";
    return;
  }
  await api.storage.local.set({ jbFeePct: Number(feeEl.value), jbRefCode: cleanRef });
  refEl.value = cleanRef;
  statusEl.textContent = "Saved. Reload openrouter.ai/models to apply.";
});

document.getElementById("refresh").addEventListener("click", async () => {
  statusEl.textContent = "Refreshing live sightings…";
  try {
    const resp = await fetch(SIGHTINGS_URL, { headers: { Accept: "application/json" } });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const sightings = await resp.json();
    await api.storage.local.set({ jbCache: { fetchedAt: Date.now(), sightings } });
    statusEl.textContent = `Updated: ${sightings?.data?.prices_as_of || "ok"}`;
  } catch (err) {
    statusEl.textContent = `Refresh failed: ${err.message}`;
  }
});

loadState();
