# Price a public evaluation before you run it

For an existing workload, [install the offline Python commands](./install.md) to check matching JSONL receipts or reprice a redacted CSV. Each command includes a synthetic demo.

From the repository root, compare the same 1,000 calls with and without cache reads. Both examples use the included rates, work offline, and need only Python 3.10 or later.

On Windows with the Python launcher, replace `./verify.sh` with `py -3 cli/jarbird_diff.py` and keep the same arguments.

```sh
./verify.sh --replay cli/sonnet-rates.json --input 2000 --output 500 --calls 1000
./verify.sh --replay cli/sonnet-rates.json --input 2000 --cached 1800 --output 500 --calls 1000
```

The JarBird feed in this file was dated December 20, 2026 at 02:24:48 UTC. Each input includes all cached tokens. The same cached quantity is assumed on both services. Costs are in US dollars.

| Cache reads per call | OpenRouter list | Lowest comparable published scenario | Difference |
|---|---:|---:|---:|
| 0 | 9.0000 | 2.1465 | 6.8535 |
| 1,800 | 5.5800 | 1.3738 | 4.2062 |

These are estimates for a fixed workload. No inference was billed for this comparison. The second scenario assumes a warm prefix, including on the very first call. To model one cold request, calculate it separately and use 999 calls for the warm case.

For an initial write followed by cache hits or misses, [compare prompt caching costs](https://jarbird.com/pricing/prompt-caching/?utm_source=gh_pages&utm_medium=calculator&utm_campaign=d3cache). To work offline, open [the dated calculator](../offline/prompt-caching.html) in your browser from a local checkout. It includes the same Sonnet snapshot and needs no key.

## Update the rates

```sh
./verify.sh --model anthropic/claude-sonnet-5.5 --save my-rates.json
./verify.sh --replay my-rates.json --input 8000 --cached 500 --output 300 --calls 200
```

The first command reads [JarBird sightings](https://jarbird.com/api/v1/sightings) and [OpenRouter model prices](https://openrouter.ai/api/v1/models). It writes only the selected model and public rates to a new file. Token counts stay local. Check both timestamps, particularly for old snapshots. The saved file can be edited, so obtain your own copy before making a purchasing decision.

The calculator multiplies uncached input, cache reads and output by the corresponding prices on each admitted route, then selects the lowest whole-route total including the list alternative. Missing cache-read rates disqualify that offer when modeling cache hits. A source mismatch on required prices, a long-context tier or missing independent reference stops the comparison. Use text only and verify model availability and context limits separately. Cache writes, tools, attachments, extra fees and dynamic route changes are outside this estimate.

## Compare an actual run

[Switch from OpenRouter and check your first bill](https://jarbird.com/docs/openrouter-migration/?utm_source=gh_pages&utm_medium=guide&utm_campaign=d3migrate).

Ordinary relays can see and may log requests and responses. Limit experiments to public data. Review [safety](https://jarbird.com/safety/) and [how to inspect an individual receipt](https://jarbird.com/docs/?utm_source=github&utm_medium=guide&utm_campaign=receipt_install#response). The [Inspect AI example](../examples/inspect-ai/) compares two runs and flags changes in provider counts. A different provider or cache hit rate can change the bill. [Audit paired JSONL receipts](../examples/receipt-audit/) to distinguish list-price differences from measured charges.

The calculator never needs keys. Only the separate `--run-live` switch invokes the existing paid probe suite, which can send eight synthetic requests, two to OpenRouter and six to JarBird. The quote's token counts and call count do not control probe size. Do not enable probes unless you intend to use both keys and accept the charges. A passing HTTP check alone cannot establish model identity or retention.
