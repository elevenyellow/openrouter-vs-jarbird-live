# Is your agent’s reported input growing?

A short user message can trigger several model calls. Each may resend instructions, tool definitions and earlier messages. Check how input grows and how much of that input the API reports reading from cache.

Run this synthetic session from the repository root with Python 3.10 or later. It uses the standard library and needs no installation, network or key.

```sh
python3 -I -B examples/session-input/session.py --demo
```

The [four calls](./synthetic.jsonl) report 1,000, 2,000, 3,000 and 4,000 input tokens. That adds up to **10,000** tokens including repeated context. The first call explicitly reports zero reads. The third omits the count. The three calls with known counts report 3,500 cached input tokens out of 7,000, or 50%. The session percentage stays `null` because one call is unknown.

## Explore the context limit

[Run the synthetic example in your browser](https://molab.marimo.io/github/elevenyellow/openrouter-vs-jarbird-live/blob/181d94b93daab6fd2d71dba3b822cbcc3f957180/examples/session-input/context_window.py/wasm).

With marimo installed, run `marimo run examples/session-input/context_window.py` from the repository root. Change how much history each call retains and see which calls fit after reserving output space. Switch the third cache counter from missing to zero to see why the denominator changes. The [notebook](./context_window.py) uses only synthetic counts.

## Check one session

Keep only these numeric fields as you receive each final usage record. One JSON line represents one model invocation. Keep calls in order, include tool follow-ups and record each streamed request once. Exclude prompts, replies, tool data, headers and identifiers. Do not pass whole API responses or execution logs.

For OpenAI or OpenRouter Chat Completions, use this projection.

```json
{"usage":{"prompt_tokens":2000,"prompt_tokens_details":{"cached_tokens":1000}}}
```

For the OpenAI Responses API, use this shape throughout the session.

```json
{"usage":{"input_tokens":2000,"input_tokens_details":{"cached_tokens":1000}}}
```

Check the expected call count independently. Replace 4 below with your count. A stream that ended without final usage leaves a gap. Do not skip that invocation or fill in zero. For diagnosing resends, exclude [OpenRouter response-cache replays](https://openrouter.ai/docs/guides/features/response-caching) from both the rows and the expected count. They can report zero billable tokens even when input was sent.

Omit missing cache fields or use `null`. Keep a measured zero. Use one model and API format per session. The input limit is 10,000 lines of at most 4,096 bytes each. Counts must be nonnegative integers below 100 million. Extra fields, malformed lines and impossible counts stop the report.

```sh
python3 -I -B examples/session-input/session.py --expect 4 < counts.jsonl
python3 -I -B examples/session-input/test_session.py
```

## Read the result

- `first_peak_call` counts from one. `increases` counts rises since the preceding call. If input grows unexpectedly, compare a short synthetic run with a bounded history against the same run with full history. Keep the model, tools and task fixed.
- `reported_coverage_pct` divides reported cache reads by the input tokens of calls that reported a count. `session_coverage_pct` requires a matching `--expect` and a count for every call. Without an expectation only the supplied rows are summarized. Count checks cannot detect a duplicate that replaces a missing call. A zero denominator yields `null`. Both percentages round to two decimals.
- Growth alone cannot identify its cause. Tool results, retrieval and longer history can all add input. Cache counters cannot establish a charge or distinguish cache writes from fresh input. For billing, [check matched receipts](../receipt-audit/).
