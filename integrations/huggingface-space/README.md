---
title: Live LLM API Price & Cache-Spread Monitor
emoji: 🐦
colorFrom: blue
colorTo: green
sdk: static
app_file: index.html
pinned: false
license: mit
short_description: Live OpenRouter vs. Jarbird Claude 5.6 & GPT-6 spreads + cache slider
tags:
  - llm-pricing
  - openrouter
  - claude-api
  - prompt-caching
  - cost-optimization
---

# Live LLM API Price & Cache-Spread Monitor

A zero-backend, zero-API-key static Hugging Face Space comparing live OpenRouter list prices against Jarbird admitted relay spot rates for Anthropic Claude 5.6 / 5.5 and OpenAI GPT-6.3 / 6.1 models.

- **Live keyless feed:** Fetches `GET https://jarbird.com/api/v1/sightings` directly in the browser via CORS.
- **Sortable spreads:** Filter by vendor (`All`, `Anthropic`, `OpenAI`, `Discounted only`) and sort by savings %, Jarbird input rate, OpenRouter list rate, or cache-read rate.
- **Interactive monthly spend & cache-hit slider:** Model monthly input/output tokens and prompt-cache hit rates to see exact OpenRouter list vs. Jarbird billed totals.
- **Honest disclosures:** Ordinary discount relays can observe and may log prompts. Pass `{"provider": {"zdr": true}}` to pin sensitive requests to OpenRouter Zero Data Retention only (list price). Synchronous `POST /api/v1/chat/completions` only (no native `/v1/messages` or `/v1/responses`), with automatic failover up to 3 attempts before streaming starts. `$1` free starter credit claimable within 7 days of signup (subject to review and daily cap); prepaid USDC top-ups from `$1` min on Base/Polygon/Arbitrum (`$10` min on Ethereum), `0%` deposit fee, `0%` beta markup capped at OpenRouter list.

- **Full Calculator:** [jarbird.com/calculator/](https://jarbird.com/calculator/)
- **Create Account:** [jarbird.com/app/signup](https://jarbird.com/app/signup?utm_source=huggingface&utm_medium=space&utm_campaign=live_spreads)
- **Source Repo:** [elevenyellow/openrouter-vs-jarbird-live](https://github.com/elevenyellow/openrouter-vs-jarbird-live)
