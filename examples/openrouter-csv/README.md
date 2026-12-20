# Reprice a redacted OpenRouter workload offline

Would one fixed Jarbird route per model have cost less for the same token counts and cache usage? Compare recorded text charges with a dated eight-model snapshot. Python 3.10 or later is enough. The script uses no network, SDK, account or key.

## Try two synthetic calls

From this directory, run

```sh
python3 -I -B reprice.py example.csv --expect 2
python3 -B -m unittest -v
```

In [example.csv](./example.csv), the first call writes a 16,000-token prefix and the second reads it. Each call adds 500 fresh input and 250 output tokens. The two recorded charges are invented.

| Two calls | USD |
|---|---:|
| Recorded in CSV | 0.0020000000 |
| Fixed-route estimate | 0.0119726934 |
| Estimate minus recorded | +0.0099726934 |

Positive means the estimate costs more. Negative means it costs less under these assumptions. This example cannot establish actual savings.

## Map your data locally

This is a **custom CSV schema**. Export formats vary. Prepare one row per completed standard text request in a private file outside this repository. Keep only these six columns. Do not copy prompts, IDs, headers, credentials or full responses.

| CSV column | Chat Completions receipt | Meaning |
|---|---|---|
| `model` | `model` | Exact standard ID in [rates.json](./rates.json) |
| `prompt_tokens` | `usage.prompt_tokens` | All input, including reads and writes |
| `completion_tokens` | `usage.completion_tokens` | All billable output, including reasoning counted here |
| `recorded_usd` | `usage.cost` | Actual nonnegative USD charge for the call |
| `cached_tokens` | `usage.prompt_tokens_details.cached_tokens` | Tokens read from cache |
| `cache_write_tokens_5m` | `usage.prompt_tokens_details.cache_write_tokens` | Written tokens, only when all writes were at the five-minute rate |

Use whole token counts and plain decimal amounts. Zero means **known zero**. Missing cache counts, unknown write durations and providers reporting fresh input separately need reconciliation first. Do not add reasoning tokens a second time. Exclude batch calls, BYOK, one-hour writes, tools, multimedia, search, funding fees and other separate charges.

```sh
python3 -I -B reprice.py /private/path/usage.csv --expect 1000
```

Set the optional `--expect` to the known request count. Invalid rows stop the comparison without partial totals. The script cannot detect duplicated rows, missing retries or mislabelled fields. Reconcile with the original bill.

## Check the estimate

The [Jarbird pricing snapshot](https://jarbird.com/api/v1/sightings) is dated December 20, 2026 at 05:24:48 UTC. The eight list prices matched the [OpenRouter catalog](https://openrouter.ai/api/v1/models) checked at 05:30 UTC. These rates can differ from the other examples in this repository.

Each rate vector contains USD per token for fresh input, output, cache reads and five-minute writes in that order. Fresh input equals total prompt tokens minus reads and writes. The calculator sums each complete route across **all rows for a model**, then selects the lowest total including the list alternative. A tie favors list. It rejects prompts reaching a captured higher price tier, counts beyond the captured context or output limits, and cache traffic on prompts below 512 tokens.

This compares published token rates with the charges you recorded. It assumes identical usage on both sides and a route available throughout each run. Eligibility, latency, answer quality and actual cache reuse can differ. The [single-model CLI](../../cli/) estimates a repeated request. To compare two completed runs instead, [audit matching receipts](../receipt-audit/) and check [the response fields](https://jarbird.com/docs/#response).
