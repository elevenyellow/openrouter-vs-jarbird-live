# Check an evaluation bill from JSONL

Use Python 3.10 or later. The audit only reads local files. It requires no SDK, network or API keys. These examples use synthetic data for standard text chat completions. The JSONL format does not imply support for the OpenAI Batch API.

[Compare list prices with matched OpenRouter charges in Colab](https://colab.research.google.com/github/elevenyellow/openrouter-vs-jarbird-live/blob/main/notebooks/compare_openrouter_charges.ipynb). Switch between a missing charge and an explicit zero using the synthetic receipts. Keep private data out of Colab and use the local commands below for your own files.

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

## Record OpenAI Python costs without saving generated text

For an existing non-streaming Chat Completions call, pass the completed OpenAI Python reply to `record(out, sample_id, reply)`. It writes one JSONL line to an open text file. Use a unique, non-sensitive string for each sample and reuse it across both jobs.

The [SDK exposes extra response fields](https://github.com/openai/openai-python#undocumented-response-properties) such as `usage.cost` from Jarbird and OpenRouter. The helper checks types before writing any fields. It uses the SDK’s Pydantic dependency.

```python
import json
import math
from pydantic import BaseModel

def record(out, sample_id, reply):
    def require(ok):
        if not ok:
            raise ValueError("Expected a complete non-streaming text receipt")

    def fields(value):
        if isinstance(value, BaseModel):
            return dict(iter(value))  # Read raw values without invoking SDK serializers.
        require(type(value) is dict)
        return value

    def number(value, *, cost=False):
        amount = cost and type(value) is float and math.isfinite(value)
        require((type(value) is int or amount) and value >= 0)
        return value

    body = fields(reply)
    require(body.get("object") == "chat.completion" and body.get("error") is None)
    row = {k: body.get(k) for k in ("id", "model", "provider")}
    row["custom_id"] = sample_id
    require(all(type(v) is str and v.strip() and v.isprintable() for v in row.values()))

    choices = body.get("choices")
    require(type(choices) is list and choices)
    row["choices"] = []
    for choice in choices:
        item = fields(choice)
        reason = item.get("finish_reason")
        require(item.get("error") is None and type(reason) is str and reason in ("stop", "length"))
        row["choices"].append({"finish_reason": reason})

    source = fields(body.get("usage"))
    usage = {k: number(source.get(k)) for k in ("prompt_tokens", "completion_tokens", "total_tokens")}
    usage["cost"] = number(source.get("cost"), cost=True)
    if "is_byok" in source:
        require(source["is_byok"] is False)
        usage["is_byok"] = False
    for key, names in (
        ("cost_details", ("baseline_cost",)),
        ("prompt_tokens_details", ("cached_tokens", "cache_write_tokens")),
        ("completion_tokens_details", ("reasoning_tokens",)),
    ):
        if source.get(key) is not None:
            details = fields(source[key])
            usage[key] = {k: number(details[k], cost=k == "baseline_cost")
                          for k in names if details.get(k) is not None}
    row["usage"] = usage
    try:
        line = json.dumps(row, allow_nan=False)
    except ValueError:
        raise ValueError("Invalid receipt number") from None
    print(line, file=out)
```

For streaming calls, [check the final usage event](../vercel-ai-sdk/streaming/) separately. If a call fails or fields are missing, stop and reconcile with the dashboard before retrying. Never fill unknown counts or charges with zero.

Use a fresh private file outside the checkout for each job. It still contains IDs, model names, providers and billing details. Pass the expected count to the audit, which checks the extra fields required for each comparison.

Ordinary relays can see and may log prompts and responses. Use only public test content. The reader also accepts rows wrapped as `custom_id`, `response.status_code` and `response.body`, as in the fixtures.

```sh
python3 receipts.py jarbird.jsonl --openrouter openrouter.jsonl --expect 1000
```

The audit exits nonzero on incomplete evidence, duplicate IDs, failed responses, unknown paired BYOK status or inconsistent counts. It prints no partial total. Without a second file it uses each response’s `usage.cost_details.baseline_cost`. Paired mode compares `usage.cost` on both sides only when sample ID, returned model, prompt, completion, cache-read, cache-write and reasoning counts match exactly. Row order can differ. Missing breakdowns stop the comparison. It retains identifiers and reference amounts in memory, one row at a time from disk.

Use the same public inputs, parameters and pricing tier in both runs. This audit cannot verify those conditions, model identity, output quality or unlogged retries. A length-limited completion can still incur a charge. Exclude tools, multimedia, separately priced cache-write durations and funding fees from this comparison. Reconcile charges with the dashboards.
