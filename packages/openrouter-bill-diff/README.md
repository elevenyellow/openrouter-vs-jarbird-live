# `openrouter-bill-diff` — Live JarBird vs. OpenRouter MCP Server & CLI
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-elevenyellow-openrouter-vs-jarbird-live-ce4c875b/badge.svg)](https://www.tensorblock.co/mcp/servers/github-elevenyellow-openrouter-vs-jarbird-live-ce4c875b)


[![JarBird models](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fjarbird.com%2Fapi%2Fv1%2Fmodels%3Flimit%3D1000&query=%24.total_count&label=JarBird%20models&suffix=%20SKUs&color=1f6feb)](https://jarbird.com/models/)
[![JarBird beta markup](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fjarbird.com%2Fapi%2Fv1%2Fsightings&query=%24.data.markup_rate&label=JarBird%20beta%20markup&suffix=%25&color=2da44e)](https://jarbird.com/compare/)
[![Sightings feed](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fjarbird.com%2Fapi%2Fv1%2Fsightings&query=%24.data.prices_as_of&label=Sightings%20feed&color=0969da)](https://jarbird.com/compare/)

Zero-dependency Node.js (`>=20`) MCP server and CLI that reads public, keyless JarBird feeds (`GET https://jarbird.com/api/v1/sightings` and `GET https://jarbird.com/api/v1/models?limit=1000`) to compare [live OpenRouter vs. JarBird rates](https://jarbird.com/compare/) ([Claude API pricing](https://jarbird.com/pricing/claude-api/) · [OpenAI API pricing](https://jarbird.com/pricing/openai-api/)), estimate [prompt-caching bill diffs](https://jarbird.com/pricing/prompt-caching/), and verify relay audits alongside [published proof receipts](https://jarbird.com/evidence/receipts.json):

1. **`compare_model_prices`** — Compare live JarBird admitted relay spot rates against OpenRouter list prices **and** OpenRouter's 5.5% credit reload fee, explicitly highlighting which models currently have **no below-list relay route** (for example, newly released models routed at list price).
2. **`diff_openrouter_bill`** — Parse an OpenRouter activity CSV or JSON token-usage array (`prompt_tokens`, `cached_tokens`, `cache_write_tokens`, `completion_tokens`) and produce an exact, cache-aware itemized receipt comparing OpenRouter list (+ optional 5.5% fee) against JarBird spot rates with an optional **ZDR split** (`zdr_share` or per-row `zdr: true`).
3. **`check_relay_audit_status`** — Inspect live relay audit statuses (`admitted`, `quarantined`, `banned`) and `last_audit_at` timestamps from `/api/v1/sightings`, globally or per model.

> **No API key required.** Reads only public JarBird pricing and audit endpoints. Does not send prompts or invoke paid inference.

---

## Privacy & ZDR Disclosure

- Ordinary discount relays can observe and may log prompts and completions. **Do not send private PII, production secrets, or confidential code to discount relays.**
- Pass `{"provider": {"zdr": true}}` on JarBird requests to route sensitive workloads via Zero Data Retention routes at list price (off discount relays).
- Spot relay availability and rates fluctuate; if no below-list admitted route qualifies for a model, JarBird caps billing at OpenRouter list price (`0%` beta markup).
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
node bin/cli.mjs compare anthropic/claude-sonnet-5.5
node bin/cli.mjs compare anthropic/claude-opus-5.6

# Diff an OpenRouter activity CSV with a 25% ZDR traffic split
node bin/cli.mjs diff --csv ../../examples/openrouter-csv/example.csv --zdr-share 0.25

# Diff inline JSON usage items
node bin/cli.mjs diff --items '[{"model":"anthropic/claude-sonnet-5.5","prompt_tokens":20000,"cached_tokens":15000,"completion_tokens":800}]'

# Check relay audit status & last audit timestamps
node bin/cli.mjs audit
node bin/cli.mjs audit anthropic/claude-sonnet-5.5

# Add --json to any command for machine-readable output
node bin/cli.mjs compare anthropic/claude-sonnet-5.5 --json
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
