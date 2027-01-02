# `openrouter-bill-diff` — Live Jarbird vs. OpenRouter MCP Server & Local Bill Auditor

[![Jarbird models](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fjarbird.com%2Fapi%2Fv1%2Fmodels%3Flimit%3D1000&query=%24.total_count&label=Jarbird%20models&suffix=%20SKUs&color=1f6feb)](https://jarbird.com/models/)
[![Jarbird beta markup](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fjarbird.com%2Fapi%2Fv1%2Fsightings&query=%24.data.markup_rate&label=Jarbird%20beta%20markup&suffix=%25&color=2da44e)](https://jarbird.com/compare/)
[![Sightings feed](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fjarbird.com%2Fapi%2Fv1%2Fsightings&query=%24.data.prices_as_of&label=Sightings%20feed&color=0969da)](https://jarbird.com/compare/)
[![elevenyellow/openrouter-vs-jarbird-live MCP server](https://glama.ai/mcp/servers/elevenyellow/openrouter-vs-jarbird-live/badges/score.svg)](https://glama.ai/mcp/servers/elevenyellow/openrouter-vs-jarbird-live)

## Browser CSV Autopsy & 1-Command Local Claude Code / Codex Audit

Prefer a zero-install browser check? Drop your OpenRouter Activity CSV (or load a sample 30-day Claude Code workload) in the 100% client-side [Jarbird OpenRouter Bill Autopsy](https://jarbird.com/bill-diff/?utm_source=npm&utm_medium=readme&utm_campaign=bill_diff_crosslink). Zero CSV rows or prompts leave your browser.

Or run the CLI completely offline on your machine to audit your **actual last 30 days of Claude Code or Codex usage** against [Jarbird](https://jarbird.com/) (zero telemetry, zero API keys, zero prompts ever read or uploaded):

```bash
# Homebrew (macOS / Linux)
brew install elevenyellow/tap/openrouter-bill-diff
openrouter-bill-diff --claude-code

# Or run v0.2.1 directly via npx (no install needed):
npx -y https://github.com/elevenyellow/openrouter-vs-jarbird-live/releases/download/v0.3.1/openrouter-bill-diff-0.2.1.tgz --claude-code
npx -y https://github.com/elevenyellow/openrouter-vs-jarbird-live/releases/download/v0.3.1/openrouter-bill-diff-0.2.1.tgz --claude-code --demo

# Shareable Markdown receipt (for Slack / Discord / GitHub) or 30-day Codex audit
openrouter-bill-diff --claude-code --days 30 --markdown
openrouter-bill-diff --codex --days 30
```

Zero-dependency Node.js (`>=20`) MCP server (`io.github.elevenyellow/openrouter-bill-diff`) and CLI that reads public, keyless Jarbird feeds (`GET https://jarbird.com/api/v1/sightings` and `GET https://jarbird.com/api/v1/models?limit=1000`) to compare [live OpenRouter vs. Jarbird rates](https://jarbird.com/compare/) ([Claude API pricing](https://jarbird.com/pricing/claude-api/) · [OpenAI API pricing](https://jarbird.com/pricing/openai-api/)), estimate [prompt-caching bill diffs](https://jarbird.com/pricing/prompt-caching/), and verify relay audits alongside [published proof receipts](https://jarbird.com/evidence/receipts.json):

1. **`audit_claude_code_bill`** (`readOnlyHint: true`) — Scan local Claude Code (`~/.claude/projects/**/*.jsonl`) or Codex (`~/.codex/sessions/**/*.jsonl`) token counters (never prompt text) against live Jarbird vs. list rates and return a personal 30-day savings receipt + 2-line `ANTHROPIC_BASE_URL` setup.
2. **`compare_model_prices`** (`readOnlyHint: true`) — Compare live Jarbird admitted relay spot rates against OpenRouter list prices **and** OpenRouter's 5.5% credit reload fee, explicitly highlighting which models currently have **no below-list relay route**.
3. **`diff_openrouter_bill`** (`readOnlyHint: true`) — Parse an OpenRouter activity CSV or JSON token-usage array (`prompt_tokens`, `cached_tokens`, `cache_write_tokens`, `completion_tokens`) and produce an exact, cache-aware itemized receipt comparing OpenRouter list (+ optional 5.5% fee) against Jarbird spot rates with an optional **ZDR split** (`zdr_share` or per-row `zdr: true`).
4. **`check_relay_audit_status`** (`readOnlyHint: true`) — Inspect live relay audit statuses (`admitted`, `quarantined`, `banned`) and `last_audit_at` timestamps from `/api/v1/sightings`, globally or per model.

> **No API key required.** Reads only public Jarbird pricing and audit endpoints. Does not send prompts or invoke paid inference.

---

## Privacy & ZDR Disclosure

- Ordinary discount relays can observe and may log prompts and completions. **Do not send private PII, production secrets, or confidential code to discount relays.**
- Pass header `X-Jarbird-ZDR: true` (on `https://jarbird.com/anthropic`) or `{"provider": {"zdr": true}}` (on `https://jarbird.com/api/v1`) to pin sensitive requests to OpenRouter Zero Data Retention at list price (off discount relays).
- Spot relay availability and rates fluctuate; if no below-list admitted route qualifies for a model, Jarbird caps billing at OpenRouter list price (`0%` beta markup, `0%` USDC deposit fee on Base/Polygon/Arbitrum vs. OpenRouter's `5.5%` card fee).
- Review full safety limits at [jarbird.com/safety](https://jarbird.com/safety/).

---

## 1-Click MCP Client Configurations

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "openrouter-bill-diff": {
      "command": "npx",
      "args": ["-y", "openrouter-bill-diff", "mcp"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "openrouter-bill-diff": {
      "command": "npx",
      "args": ["-y", "openrouter-bill-diff-mcp"]
    }
  }
}
```

### Claude Code

```bash
claude mcp add openrouter-bill-diff -- npx -y openrouter-bill-diff-mcp
```

### Windsurf / Cline / OpenCode

```json
{
  "mcpServers": {
    "openrouter-bill-diff": {
      "command": "npx",
      "args": ["-y", "openrouter-bill-diff-mcp"]
    }
  }
}
```

### Running directly from a local git clone (no npm registry needed)

```json
{
  "mcpServers": {
    "openrouter-bill-diff": {
      "command": "node",
      "args": ["/absolute/path/to/openrouter-vs-jarbird-live/packages/openrouter-bill-diff/bin/mcp.mjs"]
    }
  }
}
```

---

## CLI Usage

```bash
# Compare all synchronous chat models (live public feed, no API key)
node bin/cli.mjs compare

# Compare one model (shows list-only status honestly if no discount route exists)
node bin/cli.mjs compare anthropic/claude-sonnet-5.6
node bin/cli.mjs compare anthropic/claude-opus-5.6

# Diff an OpenRouter activity CSV with a 25% ZDR traffic split
node bin/cli.mjs diff --csv ../../examples/openrouter-csv/example.csv --zdr-share 0.25

# Diff inline JSON usage items
node bin/cli.mjs diff --items '[{"model":"anthropic/claude-sonnet-5.6","prompt_tokens":20000,"cached_tokens":15000,"completion_tokens":800}]'

# Check relay audit status & last audit timestamps
node bin/cli.mjs audit
node bin/cli.mjs audit anthropic/claude-opus-5.6

# Add --json to any command for machine-readable output
node bin/cli.mjs compare anthropic/claude-sonnet-5.6 --json
```

---

## Testing

```bash
# Offline unit, MCP stdio protocol, and CLI tests
npm test

# Live smoke test against https://jarbird.com/api/v1/sightings and /api/v1/models
npm run test:live
```

---

## Browse & Inspect on Glama

This server includes a [`glama.json`](./glama.json) manifest for the [Glama MCP Server Directory](https://glama.ai/mcp/servers). Once indexed on Glama, developers can:

- browse the server's tool schemas (`compare_model_prices`, `diff_openrouter_bill`, `check_relay_audit_status`) and inspect its quality score on [Glama MCP Servers](https://glama.ai/mcp/servers)
- test the server's tools interactively using [Glama MCP Inspector](https://glama.ai/mcp/inspector) before installing locally
