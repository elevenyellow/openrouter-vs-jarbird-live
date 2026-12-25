# Jarbird Live Spreads (VS Code / Cursor / Windsurf / VSCodium / Open VSX)

Zero-dependency, zero-API-key editor extension showing live OpenRouter vs. [Jarbird](https://jarbird.com/compare/) model spreads right in your status bar and Command Palette.

## Features

- **Live Status Bar Indicator:** Shows the current best Claude 5.6 spot discount vs. OpenRouter list (for example, `Jarbird: Opus 5.6 -67%`), refreshed every 15 minutes from public keyless `GET https://jarbird.com/api/v1/sightings`.
- **Interactive QuickPick (`Jarbird: Show Live OpenRouter Spreads`):** Click the status bar item to search all synchronous chat models with OpenRouter list, 24h `:batch`, Jarbird spot, prompt-cache read/write rates, and best admitted relay bird.
- **Quick Commands:**
  - `Jarbird: Copy OpenAI-Compatible Base URL` (`https://jarbird.com/api/v1`)
  - `Jarbird: Open Pricing & Evidence` (`https://jarbird.com/pricing/`)
  - `Jarbird: Refresh Live Sightings`

## Privacy & Pricing Notes

- **Zero API keys, zero telemetry:** Performs read-only `GET` requests to `https://jarbird.com/api/v1/sightings` only. Never reads workspace files or sends prompts.
- **Relay safety & ZDR:** When routing traffic through Jarbird, ordinary discount relays can observe and may log prompts and completions. Pass `{"provider": {"zdr": true}}` for private/PII traffic (routed off discount relays at OpenRouter list price; see [jarbird.com/safety/](https://jarbird.com/safety/)).
- **Funding & failover:** Free starter credits are claimable in the dashboard within 7 days of signup; ongoing funding uses prepaid USDC/USDT top-ups (`$1` minimum on Base, Polygon, or Arbitrum, `0%` deposit fee, `0%` beta markup capped at OpenRouter list). Automatic relay failover applies before streaming starts.

## Package & Test Locally

```bash
node --test test.mjs
npx --yes @vscode/vsce package
```
