# Test a per-response charge in Promptfoo

Will an eval fail if the model replies correctly but the charge exceeds your target? This [one-case config](./jarbird.example.yaml) checks both `OK` and a reported cost of at most $0.001. That threshold applies **after** the response. It cannot limit spending.

## Replay without a key

From this directory, install [Promptfoo 0.128.0](https://www.npmjs.com/package/promptfoo/v/0.128.0) in a disposable folder. Installation downloads packages. The replay runs the real CLI with synthetic replies, dummy keys, a reserved `.invalid` address and a mock fetch function. Tested on Node 22.22.2.

```sh
probe=$(mktemp -d) &&
  cp jarbird.example.yaml replay.mjs fixture.mjs "$probe/" &&
  npm install --prefix "$probe" --ignore-scripts --no-audit --no-fund --save-exact promptfoo@0.128.0 &&
  node "$probe/replay.mjs"
```

| Synthetic case | Expected CLI result |
| --- | --- |
| $0, $0.00005 or exactly $0.001 | Pass |
| $0.0011 | Cost assertion fails |
| Missing or malformed charge, generic adapter control, HTTP 429 | Error |
| Missing Jarbird key with unrelated provider keys present | Stop before any model request |

All nine outcomes must match for the replay to succeed. These amounts test client behavior. They do not quote a model price or measure inference.

## Keep the reported charge

In this 0.128.0 replay on a custom host, `openai:chat:` returned the text but omitted the cost. With [Promptfoo’s OpenRouter adapter](https://www.promptfoo.dev/docs/providers/openrouter/#cost-reporting), keep the `openrouter:` prefix and change **both** `apiBaseUrl` and `apiKeyEnvar` together. The prefix selects the client adapter. This config sends the request to Jarbird. Leave `cost`, `inputCost` and `outputCost` unset so estimates do not override the reported charge.

In Promptfoo’s JSON result, inspect `row.response.cost`. A missing charge produced an error and `row.cost` still showed zero. The [cost assertion](https://www.promptfoo.dev/docs/configuration/expected-outputs/deterministic/#cost) distinguishes this case from a reported zero. For a list-price comparison use [the original API receipt](https://jarbird.com/docs/#response). This adapter omits `usage.cost_details.baseline_cost` from the normal text result.

## Using the config with a real account

The replay is complete without a live run. The sample has a non-default filename so running `promptfoo eval` with no config argument does not automatically select it.

For an intentionally billable evaluation, [review relay privacy](https://jarbird.com/safety/) and [create a separate Jarbird key](https://jarbird.com/app/signup?utm_source=github&utm_medium=example&utm_campaign=promptfoo_cost). Supply `JARBIRD_API_KEY` through a secret manager in an isolated profile. Keep the key out of YAML, shell history and reports. Use the public sample prompt and no private data.

Select `jarbird.example.yaml` explicitly. Keep `maxRetries: 0` and [CLI flags](https://www.promptfoo.dev/docs/usage/command-line/) `--no-cache --no-share --no-write --safe-mode --max-concurrency 1`. Each run can incur a charge even if an assertion fails. The flags do not suppress all logging or network activity. Even with `PROMPTFOO_DISABLE_TELEMETRY=1`, this version attempts an opt-out notification with an identifier. The replay intercepts it. Keep real reports and logs private.
