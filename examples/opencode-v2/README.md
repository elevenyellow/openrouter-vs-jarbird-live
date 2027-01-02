# Use JarBird with OpenCode v2

List `jarbird/sonnet` without an API key, then decide whether to run a paid task. This alias sends the model ID `anthropic/claude-sonnet-5.5` through the native OpenAI-compatible provider. The file leaves your default model unset.

## Check local discovery

Check `opencode --version`. For a 1.x version, use the [v1 example](../opencode/) instead. V2 uses [`providers`, `settings` and `modelID`](https://opencode.ai/docs/providers/#custom). See the [migration guide](https://opencode.ai/docs/migrate-v1/#providers) before merging an existing configuration.

From this directory in a clone of the repository, run the following on macOS or Linux. If you only want the [example file](./opencode.example.json), download it and start in the folder that contains it.

```sh
scratch=$(mktemp -d) &&
  cp opencode.example.json "$scratch/opencode.json" &&
  cd "$scratch" &&
  JARBIRD_API_KEY=example-only opencode --standalone models | grep -Fx 'jarbird/sonnet'
```

Expect `jarbird/sonnet`. If it is missing, check the version and confirm the file is named `opencode.json` in the working directory. This step submits no prompt. It checks local configuration only.

## Tool calls and cache settings

In a local OpenCode 2.6.5 test with Claude Sonnet 5.5, the built-in `openrouter` provider with a `baseURL` override put `cache_control` on the last tool definition. Setting the example model’s `compatibility.cacheFormat` to `anthropic` did the same. That marker prevents JarBird from translating the request for Anthropic Messages relays. The `jarbird/sonnet` example left this option unset and sent no tool marker. Keep any required cache and privacy settings. Route and price can still vary.

## Optional paid task

Ordinary relays can see prompts, responses and project context. Use an empty scratch directory with no private data, connected tools or confidential instructions. Read the [routing notes](https://jarbird.com/safety/?utm_source=github&utm_medium=example&utm_campaign=d3opencode2) first. **One task can make several billable requests.**

1. Check that `anthropic/claude-sonnet-5.5` is in the [current catalog](https://jarbird.com/api/v1/models).
2. [Sign up for JarBird](https://jarbird.com/app/signup?utm_source=github&utm_medium=example&utm_campaign=d3opencode2), create a key in the dashboard and check your available balance. Set `JARBIRD_API_KEY` using your secret manager. Leave the key out of the JSON file and shell history.
3. Use a clean OpenCode configuration without other JarBird overrides. Global or managed settings can change the request limits. If you accept the charges, run the command below in the scratch directory. It stops if you already supply inline configuration.

```sh
test -z "${OPENCODE_CONFIG_CONTENT+x}" &&
  OPENCODE_CONFIG_CONTENT='{"providers":{"jarbird":{"models":{"sonnet":{"limit":{"output":2048}}}}}}' \
  opencode --standalone run --title "JarBird smoke test" --model jarbird/sonnet \
    "Reply only with JARBIRD_OK. Do not use tools."
```

On OpenCode 2.6.5, setting `--title` skipped a separate title request in our local test. The inline setting asks for up to 2,048 completion tokens per request through this alias for this command only. Reasoning can use part of that allowance. Input tokens, retries and extra turns can still incur charges.

Look for `JARBIRD_OK` and check dashboard activity for the successful request and total charges. For per-call evidence, the [nonstreaming HTTP API](https://jarbird.com/docs/?utm_source=github&utm_medium=example&utm_campaign=d3opencode2) reports `provider`, `usage.cost` and `usage.cost_details.baseline_cost`. Clear the environment variable and remove the scratch configuration after the test.

## Verification

On December 20, 2026 the example passed the [configuration schema](https://opencode.ai/config.json) and matched the public catalog. With [OpenCode v2.6.5](https://github.com/anomalyco/opencode/releases/tag/v2.6.5) on macOS arm64 the discovery command printed the alias. We did not test authenticated access, live inference or billing.

For a deeper check before spending, run `python3 check.py` here with OpenCode v2 on your PATH. The test uses a temporary home, a dummy key and a copy of the configuration pointed at a local server. The fixture expects one local request with the correct path, authorization header, model ID and `max_completion_tokens: 2048`, followed by a streamed reply. Live requests and other versions can behave differently. OpenCode itself may fetch catalog metadata.

## Track live balance and spend in `opencode-quota`

If you use [`slkiser/opencode-quota`](https://github.com/slkiser/opencode-quota), add Jarbird to `providers.custom` in `opencode-quota/settings.jsonc` using Jarbird's `GET https://jarbird.com/api/v1/credits` endpoint (`json-v1` format):

```jsonc
{
  "providers": {
    "custom": [
      {
        "id": "jarbird-credits",
        "providerId": "jarbird",
        "label": "Jarbird",
        "mode": "remote-api",
        "url": "https://jarbird.com/api/v1/credits",
        "format": "json-v1",
        "apiKeyEnv": "JARBIRD_API_KEY",
        "adapter": {
          "mappings": [
            {
              "resultType": "balance",
              "name": "Balance",
              "label": "Balance:",
              "unit": "USD",
              "unitPosition": "suffix",
              "metric": { "type": "value", "valueType": "balance", "value": { "path": ["data", "balance"] } }
            },
            {
              "resultType": "spend",
              "name": "Spend",
              "label": "Spend:",
              "unit": "USD",
              "unitPosition": "suffix",
              "metric": { "type": "value", "valueType": "spend", "value": { "path": ["data", "total_usage"] } }
            }
          ]
        }
      }
    ]
  }
}
```

Then enable `Jarbird` in `/quota_settings` -> **Providers**. Keep your key only in the `JARBIRD_API_KEY` environment variable, never inside `settings.jsonc`.
