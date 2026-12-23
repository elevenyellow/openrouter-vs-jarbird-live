# OpenRouter vs. JarBird Live Spread Overlay (Chrome & Firefox MV3 Extension)

Lightweight (`<200 LOC`), MIT-licensed Manifest V3 browser extension that shows **JarBird's live `0%`-markup relay rates** alongside **OpenRouter's fee-adjusted pricing** directly inline on `https://openrouter.ai/models*`.

## Privacy & Security Guarantees

- **Zero tracking, zero analytics, zero API keys.**
- **Minimal permissions:** `storage` + host permissions strictly limited to `https://openrouter.ai/*` and read-only `https://jarbird.com/api/v1/*`.
- **15-minute local cache** in `chrome.storage.local` (never phones home with browsing data).
- **Safe DOM injection only:** uses `createElement` and `textContent` (zero `innerHTML`).
- **Optional Referral Partner Code:** If you enter your own `8–16` character JarBird referral code ([get one](https://jarbird.com/app/referrals)) in the popup, deep links point to `https://jarbird.com/docs/models/<id>/?ref=<code>`; otherwise links stay clean (`https://jarbird.com/docs/models/<id>/`).

## Install Locally (Load Unpacked)

### Chrome / Brave / Arc / Edge
1. Open `chrome://extensions/` and enable **Developer mode**.
2. Click **Load unpacked** and select `extensions/openrouter-spread-overlay/`.
3. Visit `https://openrouter.ai/models` to see inline JarBird live spread pills.

### Firefox
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `extensions/openrouter-spread-overlay/manifest.json`.
3. Visit `https://openrouter.ai/models`.

## Store Packaging Checklist (Chrome Web Store & Firefox AMO)

```bash
cd extensions/openrouter-spread-overlay
zip -r openrouter-spread-overlay-v0.1.0.zip manifest.json pricing.mjs content.js popup.html popup.js
```

- Single-purpose declaration: *Displays public JarBird vs. OpenRouter model price comparisons on `openrouter.ai/models`.*
- No remote code execution, no obfuscated bundles, full MIT source auditable in this directory.

## Run Unit Tests Locally

```bash
node --test extensions/openrouter-spread-overlay/test.mjs
```
