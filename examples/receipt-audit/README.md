# Check an evaluation bill from JSONL

Use Python 3.10 or later. The audit only reads local files. It requires no SDK, network or API keys. These examples use synthetic data for standard text chat completions. The JSONL format does not imply support for the OpenAI Batch API.

For repeat runs, [install the offline commands](../../cli/install.md) and use `jarbird-receipts` for JSONL bills.

```sh
python3 receipts.py synthetic-jarbird.jsonl --expect 2
python3 receipts.py synthetic-jarbird.jsonl --openrouter synthetic-openrouter.jsonl --expect 2
python3 -B -m unittest -v
```

| Synthetic comparison | JarBird billed | Reference | Reference minus JarBird |
|---|---:|---:|---:|
| Baseline reported on those same two completions | $0.000420 | $0.000648 | +$0.000228 |
| Separate OpenRouter receipts with matching token counts | $0.000420 | $0.000390 | −$0.000030 |

The second comparison shows JarBird costing more. A positive difference against a list-price baseline cannot establish savings against an actual invoice.

## Use an existing evaluation loop

For a single file, write each nonstreaming OpenAI Python client response with `reply.model_dump_json()` on its own line. For paired runs, use stable unique sample IDs across both jobs. The following helper runs after each existing call and leaves the generated text out of the log.

```python
import json

def record(out, sample_id, reply):
    body = reply.model_dump(mode="json", include={"id", "model", "provider", "usage", "choices", "error"})
    body["choices"] = [
        {k: choice.get(k) for k in ("finish_reason", "error")}
        for choice in body["choices"]
    ]
    print(json.dumps({"custom_id": str(sample_id), **body}), file=out)
```

Use a fresh file for each job, keep logs private and pass the expected number of calls. Ordinary relays can see and may log prompts and responses. Use only public test content. The reader also accepts rows wrapped as `custom_id`, `response.status_code` and `response.body`, as in the fixtures.

```sh
python3 receipts.py jarbird.jsonl --openrouter openrouter.jsonl --expect 1000
```

The audit exits nonzero on incomplete evidence, duplicate IDs, failed responses, unknown paired BYOK status or inconsistent counts. It prints no partial total. Without a second file it uses each response’s `usage.cost_details.baseline_cost`. Paired mode compares `usage.cost` on both sides only when sample ID, returned model, prompt, completion, cache-read, cache-write and reasoning counts match exactly. Row order can differ. Missing breakdowns stop the comparison. It retains identifiers and reference amounts in memory, one row at a time from disk.

Use the same public inputs, parameters and pricing tier in both runs. This audit cannot verify those conditions, model identity, output quality or unlogged retries. A length-limited completion can still incur a charge. Exclude tools, multimedia, separately priced cache-write durations and funding fees from this comparison. Reconcile charges with the dashboards.
