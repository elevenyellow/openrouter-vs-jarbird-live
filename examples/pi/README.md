# Try a JarBird model in Pi without changing your provider settings

Pi requires a model ID and provides defaults for optional settings. [models.mjs](./models.mjs) fills in the advertised token limits and converts JarBird’s list prices from USD per token to USD per **million** tokens. It prints a [Pi provider configuration](https://docs.pi.dev/latest/models-configuration) to stdout and leaves your settings alone.

## Check local discovery

Use Node.js 22.19+ and Pi 1.10.0 on macOS or Linux. From this directory, list the bundled December 20, 2026 example in an isolated agent directory. You need no account or API key.

```sh
scratch=$(mktemp -d) &&
  node models.mjs > "$scratch/models.json" &&
  (
    cd "$scratch" &&
    env -i PATH="$PATH" HOME="$scratch" JARBIRD_API_KEY=example-only \
      pi --agent-dir "$scratch" --offline --no-context-files --no-skills \
      --no-mcp --no-extensions --no-prompt-templates --no-themes \
      --no-approve --list-models jarbird
  )
```

Expect `jarbird`, `anthropic/claude-sonnet-5.5`, `1M` context and `128K` maximum output. Pi can hide the model without the placeholder key. The file contains a literal `$JARBIRD_API_KEY` reference. The [CLI’s offline flag](https://docs.pi.dev/latest/cli) suppresses automatic network activity. A prompt can still submit a request. Keep the command in list mode.

## Generate from current prices

Replace the ID below to try another standard model. The optional command makes one anonymous HTTPS GET to the [public catalogue](https://jarbird.com/api/v1/models). It uses the ID to filter the response locally.

```sh
node models.mjs --catalogue anthropic/claude-sonnet-5.5
```

To check a fresh result in Pi, substitute that command for `node models.mjs` in the first block. Keep the fresh directory and the isolated environment. Your usual Pi profile can contain stored credentials, other providers with the same model ID or extensions that see prompts.

The example selects text input, disables Pi’s thinking controls and requires advertised support for tools and `max_tokens`. It rejects incomplete catalogues, ambiguous or suffixed IDs and missing limits or price fields. An advertised limit or capability can differ by [endpoint](../model-discovery/).

**Pi’s estimate can differ from your bill.** This example converts standard catalogue rates, including the ordinary cache-write rate. It omits long-context tiers and longer cache durations. Pi 1.10.0 [uses provider-reported OpenRouter cost only for recognized OpenRouter models](https://github.com/earendil-works/pi/blob/v1.10.0/packages/ai/src/utils/openrouter-cost.ts). Check the dashboard for charges or read [`usage.cost` on the API response](https://jarbird.com/docs/#response).

For live use, [review relay privacy](https://jarbird.com/safety/) before [creating a JarBird key](https://jarbird.com/app/signup?utm_source=github&utm_medium=example&utm_campaign=pi_models). Keep a separate agent directory and supply `JARBIRD_API_KEY` through a secret manager. Select the exact provider and ID with `--provider jarbird --model anthropic/claude-sonnet-5.5`. A task can send code or file contents and make several billable requests. Start with public data in an empty project. Local discovery cannot establish authentication, availability, routing or actual charges.

## Verify the conversion

`node --test test.mjs` runs offline using only Node. To replay the same synthetic stream under two provider IDs, install the pinned Pi adapter in a disposable directory. This fetches npm packages. The test injects a mock transport and uses a reserved `.invalid` host and a dummy key.

```sh
probe=$(mktemp -d) &&
  cp models.mjs wire.mjs "$probe/" &&
  npm install --prefix "$probe" --ignore-scripts --no-audit --no-fund --save-exact @earendil-works/pi-ai@1.10.0 &&
  node "$probe/wire.mjs"
```

The fixture counts 25 input tokens, including 10 cache reads, plus 2 output tokens. At the sample list rates, `(15 × 2 + 10 × 0.10 + 2 × 10) / 1,000,000` gives $0.000051. The synthetic receipt deliberately reports $0.000020. These amounts test the adapter. JarBird’s relay billing checks would reject cached usage on a 25-token prompt.

**Check cache markers before comparing costs.** With short cache retention, this Pi 1.10.0 test changes only the provider ID. For `openrouter`, Pi adds `cache_control` to the system text, last tool definition and user text. For `jarbird`, Pi adds none. A marker alone cannot establish a cache hit.

For this Sonnet 5.5 request, a tool-definition marker prevents translation to an Anthropic Messages relay. OpenRouter can still be eligible. Keep the separate `jarbird` provider and leave `compat.cacheControlFormat` unset as in the generated configuration. Preserve your privacy settings and tool history.

For each live step, compare the reported charge, cache reads and writes in the receipts. If the amounts for `usage.cost` and `usage.cost_details.baseline_cost` are equal and positive, that step ran at [list price](https://jarbird.com/docs/#list-price). A missing charge is unknown.
