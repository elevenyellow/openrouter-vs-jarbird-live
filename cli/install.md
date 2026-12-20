# Check a bill or estimate a workload offline

Choose the evidence you have. All three commands run locally with Python 3.10 or later. They need no runtime dependencies, network, SDK or keys.

| Input | Command | Difference shown |
|---|---|---|
| [Jarbird JSONL receipts](https://github.com/elevenyellow/openrouter-vs-jarbird-live/tree/main/examples/receipt-audit) | `jarbird-receipts` | Same-response baseline minus billed USD |
| Receipts from both services | `jarbird-receipts` with `--openrouter` | Matched OpenRouter charges minus Jarbird charges |
| [Six-column CSV](https://github.com/elevenyellow/openrouter-vs-jarbird-live/tree/main/examples/openrouter-csv) | `jarbird-reprice` | Fixed-route estimate minus recorded USD |
| [Redacted per-call JSONL](https://github.com/elevenyellow/openrouter-vs-jarbird-live/tree/main/examples/openrouter-csv#compare-redacted-chat-completions-usage-directly) | `jarbird-usage` on stdin | Fixed-route estimate minus recorded USD |

## Try the synthetic examples

From the root of a clean, reviewed [source checkout](https://github.com/elevenyellow/openrouter-vs-jarbird-live), install the three commands with [uv](https://docs.astral.sh/uv/guides/tools/). Installation can download Python and build tools. Use the commands directly after installation to keep private inputs offline.

```sh
uv tool install .
jarbird-receipts --demo
jarbird-reprice --demo
jarbird-usage --demo
```

The paired example reports `difference_usd` of `-0.00003`. The CSV and redacted usage examples both report `+0.0099726934` for the December 20, 2026 snapshot. **All three examples put Jarbird higher.** The audit and the two estimates subtract in opposite directions. All recorded charges in the demos are invented.

To run just the receipt demo from the same reviewed Git revision without a persistent installation, use this in a POSIX shell or PowerShell from the checkout. Check that `git rev-parse HEAD` returns the full commit you reviewed before running it. The installer fetches source from that revision. Always specify the source instead of relying on a matching package name.

```sh
uvx --isolated --from "git+https://github.com/elevenyellow/openrouter-vs-jarbird-live.git@$(git rev-parse HEAD)" jarbird-receipts --demo
```

The scripts also work directly from source without uv or installation.

```sh
python3 -I -B examples/receipt-audit/receipts.py --demo
python3 -I -B examples/openrouter-csv/reprice.py --demo
python3 -B examples/openrouter-csv/usage_jsonl.py --demo
```

On Windows, use `py -3` in place of `python3`. Remove the installed commands with `uv tool uninstall jarbird-receipts`.

## Check your own files

Use private files outside the checkout. Exclude credentials, prompts and generated content. The examples below assume 100 completed text calls. Replace the paths and count with your own.

```sh
jarbird-receipts jarbird.jsonl --expect 100
jarbird-receipts jarbird.jsonl --openrouter openrouter.jsonl --expect 100
jarbird-reprice usage.csv --expect 100
```

Use unique sample IDs and the same public inputs, settings and pricing tier for paired runs. Model and token breakdowns must match. The same-response baseline is a reference price. A matched charge comparison still cannot verify quality or recover missing retries.

For the CSV, map the six columns first. Include cache reads and five-minute writes in the total prompt count. This estimate holds token use fixed and assumes a single available route per model at the bundled snapshot rates. Actual cache hits and route availability can differ. Reconcile each run with the original bill and [check the API response fields](https://jarbird.com/docs/#response).

If you already have redacted per-call JSONL, you can skip the CSV. Supply exactly the fields in the [example](https://github.com/elevenyellow/openrouter-vs-jarbird-live/blob/main/examples/openrouter-csv/example-usage.jsonl) on standard input. Exclude prompts, IDs, credentials and any records with unknown charges or cache counts. OpenRouter Activity exports are aggregated and cannot substitute for per-call usage.

This example assumes zero cache writes. In a POSIX shell or Windows Command Prompt, run

```sh
jarbird-usage --expect 100 < usage.jsonl
```

For PowerShell, use `Get-Content -Encoding UTF8 usage.jsonl | jarbird-usage --expect 100`. Include `--confirmed-5m` only after checking every nonzero write was billed at the Anthropic five-minute rate. The command rejects writes without that confirmation.

## Verify a local build

From a clean checkout, build the source archive and wheel with uv. The check expects one wheel under `dist/`. It installs only that wheel in a temporary environment with the package index disabled, runs the packaged tests and exercises all three commands outside the checkout.

```sh
uv build
python3 -I -B cli/check_wheel.py
```
