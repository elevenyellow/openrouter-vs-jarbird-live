# DeepEval CI Cookbook: 1-Line JarBird Base URL Swap

Run non-PII CI evaluations in [DeepEval](https://docs.confident-ai.com/) against **JarBird** (`https://jarbird.com/api/v1`) instead of paying full OpenRouter list price on synthetic benchmark datasets.

## 1-Line Base URL Swap

If your DeepEval suite already calls an OpenRouter- or OpenAI-compatible judge model, swap the base URL and key:

```bash
export OPENROUTER_BASE_URL="https://jarbird.com/api/v1"
export JARBIRD_API_KEY="jb_..."
```

Or use the drop-in `JarBirdDeepEvalModel` wrapper in [`jarbird_deepeval_model.py`](./jarbird_deepeval_model.py), which:
- Reads `OPENROUTER_BASE_URL` (default `https://jarbird.com/api/v1`) and `JARBIRD_API_KEY`.
- Supports `JARBIRD_ZDR=1` (injecting `{"provider": {"zdr": true}}`) when evaluating sensitive or confidential fixtures.
- Tracks **API-reported** `usage.cost` and `usage.cost_details.baseline_cost` across every judge call and prints an itemized CI receipt without inventing numbers.

## Example Non-PII CI Run

```bash
# Offline synthetic smoke check (no API key, no network call)
python3 integrations/deepeval/eval_non_pii_ci.py --dry-run

# Live non-PII CI run (requires JARBIRD_API_KEY; incurs real token charges)
OPENROUTER_BASE_URL=https://jarbird.com/api/v1 \
JARBIRD_API_KEY="$JARBIRD_API_KEY" \
python3 integrations/deepeval/eval_non_pii_ci.py

# Sensitive eval fixture run (forces provider.zdr: true at list price)
OPENROUTER_BASE_URL=https://jarbird.com/api/v1 \
JARBIRD_API_KEY="$JARBIRD_API_KEY" \
JARBIRD_ZDR=1 \
python3 integrations/deepeval/eval_non_pii_ci.py
```

## Privacy & Pricing Disclosure

- **Non-PII CI evals only on default relays:** Ordinary discount relays can observe and may log prompts and completions. Keep customer PII, proprietary codebases, and secrets out of default relay evals, or set `JARBIRD_ZDR=1` (`provider: {"zdr": true}`).
- **No guaranteed savings on every model:** Some models have no below-list admitted relay route at a given time (JarBird caps billing at OpenRouter list price). Check `usage.cost` vs `usage.cost_details.baseline_cost` in your actual run receipt.
- Review [jarbird.com/safety](https://jarbird.com/safety/) before enabling in CI.

## Run Unit Tests

```bash
python3 -m unittest discover -s integrations/deepeval -p 'test_*.py'
```
