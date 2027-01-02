---
title: OpenRouter vs Jarbird Live Spreads & Bill Diff
emoji: 🐦
colorFrom: blue
colorTo: green
sdk: static
app_file: index.html
pinned: false
license: mit
short_description: Live OpenRouter vs Jarbird spreads, Opus/Sonnet 5.6 real-time vs batch, cache break-even & ZDR calculator.
---

# OpenRouter vs. Jarbird — Live Spread & Bill-Diff Calculator

Zero-backend, zero-dependency single-file HTML/CSS/JS web app that fetches public, keyless Jarbird feeds (`https://jarbird.com/api/v1/sightings` and `https://jarbird.com/api/v1/models?limit=1000`) directly in the browser, with a verified embedded snapshot fallback (`2026-12-25T01:13:48Z`) and 1-click JSON paste refresh when cross-origin browser fetches are blocked.

## What It Compares

- **Real-Time Claude Opus 5.6 & Sonnet 5.6 vs. OpenRouter Real-Time List & 24h `:batch`:** Side-by-side synchronous spot rates against both OpenRouter's standard list tier and its 24-hour async `:batch` tier.
- **Prompt-Cache Break-Even Slider:** Compare a warm pinned OpenRouter cache hit rate against a relay's achieved cache hit rate to see the exact crossover point where Jarbird saves money—or where a warm single-upstream cache still costs less.
- **OpenRouter Top-Up Fee Drag vs. Jarbird 0% Stablecoin Deposit Fee:** Models OpenRouter's `5.5%` Standard card, `8.0%` Business, or `5.0%` Crypto reload fee against Jarbird's prepaid native USDC (`$1` minimum on Base, Polygon, or Arbitrum; `$10` minimum on Ethereum) and Ethereum USDT (`$10` minimum) top-ups (`0%` deposit fee, `0%` beta markup capped at OpenRouter list, plus a `$1` starter credit on verified Google sign-in).
- **Zero Data Retention (`provider.zdr: true`) Lane Split:** Model any percentage of private/PII traffic routed strictly off ordinary discount relays at OpenRouter list price.

## Deploy Anywhere

- **GitHub Pages (Live):** [https://elevenyellow.github.io/openrouter-vs-jarbird-live/live-spreads.html](https://elevenyellow.github.io/openrouter-vs-jarbird-live/live-spreads.html)
- **HuggingFace Static Space:** Push `spaces/openrouter-live-spreads/` (`README.md` + `index.html`) directly to any HuggingFace Space configured with `sdk: static`.
- **Local browser:** Open `index.html` directly—no build step, no API key, no backend.

## Privacy & Reliability Disclosures

- Ordinary discount relays can observe and may log prompts and completions. Pass `{"provider": {"zdr": true}}` for sensitive or PII traffic ([jarbird.com/safety/](https://jarbird.com/safety/)).
- Automatic relay failover runs **before streaming starts**.
- Live spot relay availability and rates fluctuate; models without a qualifying below-list admitted relay route are billed at OpenRouter list price (`0%` beta markup).
