# Reprice a redacted OpenRouter workload offline

Would one fixed Jarbird route per model have cost less for the same token counts and cache usage? Compare recorded text charges with a dated eight-model snapshot. Python 3.10 or later is enough. The script uses no network, SDK, account or key.

For repeat runs, [install the offline commands](../../cli/install.md) and use `jarbird-reprice` for CSV or `jarbird-usage` for redacted JSONL.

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

What if the second call misses the cache? In the [Sonnet cache calculator](https://jarbird.com/pricing/prompt-caching/?utm_source=github&utm_medium=example&utm_campaign=d3cachemiss#workload), keep the token counts above, set **Calls in batch** to 2 and choose `robin`. Compare **Both hit** with **Jarbird misses** to price a second write. The calculator uses its own snapshot and OpenRouter list prices.

## Compare redacted Chat Completions usage directly

If you already record per-call usage, you can skip making a CSV. [OpenRouter Activity exports](https://openrouter.ai/docs/cookbook/administration/activity-export) group requests. This check needs **one completed text request per line** so it can reject unsupported price tiers and cache counts.

Run the same two synthetic calls as [redacted JSON Lines](./example-usage.jsonl). Both commands give the same estimate.

```sh
python3 -B usage_jsonl.py --demo
python3 -B usage_jsonl.py --expect 2 --confirmed-5m < example-usage.jsonl
```

For a private run, select only the following fields from each final [Chat Completions usage record](https://openrouter.ai/docs/cookbook/administration/usage-accounting). Keep the nesting in the example. Exclude identifiers, messages, headers, keys and all other fields **before** writing the file. Keep it outside this repository.

- Exact `model`, plus `usage.prompt_tokens`, `completion_tokens`, `total_tokens`, numeric `cost` in USD and `is_byok` set to `false`.
- Both `usage.prompt_tokens_details.cached_tokens` and `cache_write_tokens`. Never substitute zero for an unknown count.
- Optional `usage.completion_tokens_details.reasoning_tokens`, already included in output.

Use only standard text calls without separate charges, tools, batch discounts or media. The selected fields alone cannot establish that a request qualified. Set `--expect` to the count you reconciled. Omit `--confirmed-5m` for workloads without writes. Only supply it if every write was billed at the Anthropic [five-minute rate](https://openrouter.ai/docs/guides/best-practices/prompt-caching). A write count alone cannot establish its duration.

```sh
python3 -B usage_jsonl.py --expect 1000 < /private/path/usage.jsonl
```

The checker reads UTF-8 lines of up to 4,096 bytes from stdin. It uses the same snapshot and pricing rules as the CSV example. Invalid records or a count mismatch stop the comparison without printing any totals.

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
