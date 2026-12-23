# OpenRouter vs. JarBird Live Bill-Diff GitHub Action

Zero-dependency, zero-API-key Node 20 GitHub Action that scans PR diffs and LLM config files (`promptfooconfig.yaml`, `litellm_config.yaml`, `opencode.json`, `.ts`, `.py`, `.json`), compares referenced models against live public JarBird feeds (`GET https://jarbird.com/api/v1/sightings`), flags live cost cliffs, and writes a Markdown bill-diff summary.

## Features

- **Zero API keys, zero npm install:** Pure Node 20+ reading public keyless JarBird endpoints.
- **Live cost-cliff alerts:**
  - Flags **`gemini-3.8-flash`** ahead of its scheduled **Jan 1, 2027 price doubling (`$0.75/$3.75 → $1.50/$7.50` per MTok)**.
  - Flags **`gpt-6.3-astra`** (and any model with live `overrides` in sightings) for the **`>272K` prompt-token tier cliff** (`$8/$40 → $16/$60` per MTok in live sightings).
  - Models **OpenRouter top-up fee drag** (`5.5%` Standard card, `8.0%` Business, `5.0%` Crypto) vs. JarBird `0%` beta markup capped at OpenRouter list.
- **Optional OSS Maintainer Referral CTA (`referral-code`):** Set `referral-code: ${{ vars.JARBIRD_REF }}` (sanitized `^[a-z0-9]{8,16}$`) to earn `10%` in JarBird API credits on referred paid relay spend (capped at `$25`/referral over `90` days; [get a code](https://jarbird.com/app/referrals)) to offset your repo's CI eval costs.
- **Honest caveats included automatically:** Notes when warm single-upstream OpenRouter prompt caches can beat relays ([prompt-caching guide](https://jarbird.com/pricing/prompt-caching/)) and reminds contributors to pass `{"provider": {"zdr": true}}` for private/PII prompts ([safety limits](https://jarbird.com/safety/)).

## Usage

```yaml
name: LLM Bill Diff Check
on:
  pull_request:
    paths:
      - "**/*.yaml"
      - "**/*.yml"
      - "**/*.json"
      - "**/*.ts"
      - "**/*.py"

permissions:
  contents: read
  pull-requests: write

jobs:
  bill-diff:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 2

      - id: diff
        uses: elevenyellow/openrouter-vs-jarbird-live/actions/openrouter-bill-diff@main
        with:
          monthly-tokens-millions: "50"
          openrouter-fee-pct: "5.5"
          # Optional: OSS maintainers can set vars.JARBIRD_REF to fund CI evals with 10% API credits
          referral-code: ${{ vars.JARBIRD_REF }}

      - name: Comment bill diff on PR
        if: steps.diff.outputs.models-detected != ''
        uses: actions/github-script@v7
        with:
          script: |
            await github.rest.issues.createComment({
              issue_number: context.issue.number,
              owner: context.repo.owner,
              repo: context.repo.repo,
              body: process.env.BILL_DIFF_MD,
            });
        env:
          BILL_DIFF_MD: ${{ steps.diff.outputs.bill-diff-markdown }}
```

## Run Unit Tests Locally

```bash
node --test actions/openrouter-bill-diff/test.mjs
```
