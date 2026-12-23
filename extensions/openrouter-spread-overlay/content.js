/* OpenRouter vs. JarBird Live Spread Overlay — MV3 Content Script (<100 LOC, safe DOM APIs only) */
(async () => {
  const api = typeof browser !== "undefined" ? browser : chrome;
  const pricing = await import(api.runtime.getURL("pricing.mjs"));
  const PILL_ATTR = "data-jarbird-spread-pill";

  async function loadConfigAndFeed() {
    const stored = await api.storage.local.get(["jbCache", "jbRefCode", "jbFeePct"]);
    const feePct = Number.isFinite(Number(stored.jbFeePct)) ? Number(stored.jbFeePct) : pricing.DEFAULT_FEE_PCT;
    const refCode = pricing.sanitizeReferralCode(stored.jbRefCode || "");
    const now = Date.now();

    if (stored.jbCache && now - stored.jbCache.fetchedAt < pricing.CACHE_TTL_MS && stored.jbCache.sightings) {
      return { index: pricing.indexSightings(stored.jbCache.sightings, feePct), refCode, feePct };
    }

    try {
      const [sightingsResp] = await Promise.all([
        fetch(pricing.SIGHTINGS_URL, { headers: { Accept: "application/json" } }),
        fetch(pricing.MODELS_URL, { headers: { Accept: "application/json" } }).catch(() => null),
      ]);
      if (!sightingsResp.ok) return { index: new Map(), refCode, feePct };
      const sightings = await sightingsResp.json();
      await api.storage.local.set({ jbCache: { fetchedAt: now, sightings } });
      return { index: pricing.indexSightings(sightings, feePct), refCode, feePct };
    } catch {
      return { index: new Map(), refCode, feePct };
    }
  }

  function makePill(entry, refCode) {
    const a = document.createElement("a");
    a.setAttribute(PILL_ATTR, entry.id);
    a.href = pricing.buildJarbirdModelUrl(entry.id, refCode);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = pricing.formatOverlayPill(entry);
    a.title = entry.hasBelowListRoute
      ? `JarBird admitted relay (${entry.bestRoute}): ${entry.savedVsListPct}% below list, ${entry.savedVsFeePct}% below OpenRouter + ${entry.feePct}% fee. Ordinary relays may log prompts; pass provider.zdr: true for ZDR at list.`
      : `No below-list relay route right now. JarBird caps billing at OpenRouter list (0% beta markup).`;
    Object.assign(a.style, {
      display: "inline-block",
      marginLeft: "8px",
      padding: "2px 7px",
      borderRadius: "999px",
      fontSize: "11px",
      fontWeight: "600",
      lineHeight: "1.4",
      textDecoration: "none",
      verticalAlign: "middle",
      border: entry.hasBelowListRoute ? "1px solid #2da44e" : "1px solid #6e7781",
      backgroundColor: entry.hasBelowListRoute ? "rgba(45,164,78,0.12)" : "rgba(110,119,129,0.12)",
      color: entry.hasBelowListRoute ? "#1a7f37" : "#57606a",
    });
    return a;
  }

  function injectPills(index, refCode) {
    if (!index || index.size === 0) return;
    const links = document.querySelectorAll('a[href*="/"]');
    for (const link of links) {
      if (link.hasAttribute(PILL_ATTR)) continue;
      if (link.nextElementSibling && link.nextElementSibling.hasAttribute(PILL_ATTR)) continue;
      const modelId = pricing.extractModelIdFromHref(link.getAttribute("href") || "");
      if (!modelId) continue;
      const entry = index.get(modelId);
      if (!entry) continue;
      link.insertAdjacentElement("afterend", makePill(entry, refCode));
    }
  }

  const state = await loadConfigAndFeed();
  injectPills(state.index, state.refCode);

  let timer = null;
  const observer = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      injectPills(state.index, state.refCode);
    }, 250);
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
