# Compare cost and provider changes across two Inspect AI runs

Before expanding a public evaluation, rerun the same small sample. Did the bill change? Did a different provider serve it? Did both answers pass? This example uses Inspect’s [OpenAI-compatible provider](https://inspect.aisi.org.uk/providers.html#openai-compatible) with a JarBird key, two arithmetic samples and a local exact-match scorer.

If you already use Inspect with OpenRouter, the model name changes from `openrouter/anthropic/claude-sonnet-5.5` to `openai-api/jarbird/anthropic/claude-sonnet-5.5`. Keep your OpenRouter variables intact. This setup uses separate `JARBIRD_BASE_URL` and `JARBIRD_API_KEY` variables. Provider-specific options such as OpenRouter’s automatic prompt caching can differ.

## Run a local check without an API key

In this directory on macOS or Linux, use Python 3.13 and a clean environment.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install inspect-ai==0.3.298 openai==3.74.1
python check.py
python -m unittest -v
```

The fixture runs Inspect twice against a local server. It supplies a dummy key, scores four synthetic answers and reads the resulting `.eval` logs. **All amounts below are invented test data.**

| Run | Exact matches | Providers | Recorded test charge |
|---|---:|---|---:|
| First | 2/2 | mock-a twice | $0.0020 |
| Second | 2/2 | mock-a and mock-b | $0.0024 |

Expect `"provider_counts_changed": true` and `"change_usd": "0.0004"`. Equal scores on this fixture demonstrate the scorer and log parser only.

## Try one public sample on JarBird (optional, billable)

Ordinary relays can see and may log prompts and responses. Use public inputs only, including any instructions or context. Read [how routing works](https://jarbird.com/safety/?utm_source=github&utm_medium=example&utm_campaign=d3inspect) and check the [current model catalog](https://jarbird.com/api/v1/models). Use another setup if your evaluation requires a fixed backend or private inputs.

[Sign up for JarBird](https://jarbird.com/app/signup?utm_source=github&utm_medium=example&utm_campaign=d3inspect), create a key, check the balance and supply `JARBIRD_API_KEY` through your secret manager. Use a clean shell without Inspect overrides. The command below uses one sample, one model generation, a 64-token output cap and zero client retries. A token limit does not cap dollar spend.

```sh
run_sample() {
  test -n "$JARBIRD_API_KEY" || return 1
  JARBIRD_BASE_URL=https://jarbird.com/api/v1 inspect eval public_task.py \
    --model openai-api/jarbird/anthropic/claude-sonnet-5.5 \
    -M stream=false -M max_retries=0 --max-retries 0 \
    --max-tokens 64 --max-connections 1 --limit 1 --log-dir "$1"
}
mkdir -p logs &&
  first=$(mktemp -d logs/first.XXXXXX) &&
  run_sample "$first" &&
  python audit.py "$first"/*.eval
```

Confirm a successful request and the charge in the JarBird dashboard. Keep your first log local. It contains model inputs and outputs. If a request times out, check dashboard activity before retrying.

## Before scaling up, compare another run

When you next run this workload, keep the task and settings unchanged. Recreate the function and set `first` to the previous log directory if your shell changed. This second invocation is also billable.

```sh
second=$(mktemp -d logs/second.XXXXXX) &&
  run_sample "$second" &&
  python audit.py "$first"/*.eval "$second"/*.eval
```

The audit streams samples from local logs. It sums the API’s `usage.cost` and reports `usage.cost_details.baseline_cost` separately. The baseline is JarBird’s reference cost for those responses. The change is the second recorded charge minus the first. A different provider mix, response length or cache state can affect the result. Check the actual answers before drawing conclusions. Matching provider names do not establish identical backend deployments.

A single-log report counts skipped Inspect cache reads and unrelated model events. The two-log comparison rejects those cases, overlapping response IDs and differences in sample IDs, targets, model or recorded request data apart from Inspect’s per-request `x-irid`. Both modes reject missing billing data and reported retries. Neither can see calls absent from the logs. Check charges against the dashboard before increasing the sample count.

Verified on December 20, 2026 with Inspect AI 0.3.298 and OpenAI Python 3.74.1 against the local fixture only. We did not run a paid evaluation.
