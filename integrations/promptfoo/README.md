# Promptfoo CI Cookbook: 1-Line `OPENROUTER_BASE_URL` Swap + ZDR Lane

Run non-PII [Promptfoo](https://www.promptfoo.dev/) CI evaluations on **JarBird** (`https://jarbird.com/api/v1`) by setting a single base URL environment variable — with an explicit side-by-side **ZDR lane** (`provider: {"zdr": true}`) for sensitive prompt suites.

> **Looking for per-response cost assertion replay?** See also [`examples/promptfoo/`](../../examples/promptfoo/), which includes a 9-case offline Promptfoo `0.128.0` cost-threshold test harness.

## 1-Line CI Swap

```bash
export OPENROUTER_BASE_URL="https://jarbird.com/api/v1"
export JARBIRD_API_KEY="jb_..."

npx promptfoo@latest eval \
  -c integrations/promptfoo/promptfooconfig.yaml \
  --no-cache --no-share --safe-mode --max-concurrency 1
```

## GitHub Actions Snippet (Non-PII Eval Suite)

```yaml
- name: Run non-PII Promptfoo evals via JarBird
  env:
    OPENROUTER_BASE_URL: https://jarbird.com/api/v1
    JARBIRD_API_KEY: ${{ secrets.JARBIRD_API_KEY }}
    PROMPTFOO_DISABLE_TELEMETRY: "1"
  run: |
    npx --yes promptfoo@0.128.0 eval \
      -c integrations/promptfoo/promptfooconfig.yaml \
      --no-cache --no-share --safe-mode --max-concurrency 1
```

## Privacy, ZDR & Honest Pricing Notes

- **Use `openrouter:` adapter + `apiBaseUrl: {{env.OPENROUTER_BASE_URL}}`:** Keeping the `openrouter:` provider prefix preserves OpenRouter-style `usage.cost` reporting while directing HTTP traffic to `https://jarbird.com/api/v1`.
- **Two lanes in [`promptfooconfig.yaml`](./promptfooconfig.yaml):**
  1. `JarBird Spot (non-PII CI)` — standard routing for public/synthetic eval fixtures.
  2. `JarBird ZDR (sensitive fixtures)` — passes `provider: { zdr: true }` to stay off ordinary discount relays (billed at OpenRouter list price).
- **No invented savings:** Actual billed cost depends on live admitted relay availability for the chosen model; if no below-list route qualifies, JarBird caps billing at OpenRouter list price. Review [jarbird.com/safety](https://jarbird.com/safety/).

## Validate Config Locally

```bash
node --test integrations/promptfoo/test_promptfoo_cookbook.mjs
```
