# Test Jarbird in OpenCode 1.19.6

Using OpenCode 2? Start with the [v2 configuration](../opencode-v2/).

Try one named model in a scratch project while keeping your existing provider and default model. The sample maps `jarbird/sonnet` to `anthropic/claude-sonnet-5.5` using the OpenAI-compatible adapter.

## 1. Check the configuration without spending anything on inference

Save [opencode.example.json](./opencode.example.json) as `opencode.json` in an empty directory. Leave the environment reference in the file. Keep your real key out of source control and shell history.

From that directory on macOS or Linux, run

```sh
JARBIRD_API_KEY=example-only opencode models jarbird
```

Look for `jarbird/sonnet`. This checks local discovery. It does not authenticate or establish that the model is available to your account.

## 2. Optionally run one public test

This step can cost money. OpenCode may make several requests per task. Ordinary relays can see the inputs, including any context your tools send. Use a clean project with no private files, confidential instructions or connected tools. Review [how Jarbird handles prompts](https://jarbird.com/safety/?utm_source=github&utm_medium=example&utm_campaign=d3opencode) first.

[Create a Jarbird key](https://jarbird.com/app/signup?utm_source=github&utm_medium=example&utm_campaign=d3opencode) and check your balance. Make the key available as `JARBIRD_API_KEY` through your local secret manager. Confirm the model is still listed in [the current catalog](https://jarbird.com/api/v1/models).

```sh
opencode run --model jarbird/sonnet "Reply only with JARBIRD_OK. Do not use tools."
```

Check your Jarbird activity and the total charge for the whole task. A successful answer by itself doesn’t tell you which provider served it. For a per-call comparison, the [nonstreaming HTTP API](https://jarbird.com/docs/?utm_source=github&utm_medium=example&utm_campaign=d3opencode) returns `provider`, `usage.cost` and `usage.cost_details.baseline_cost`.

## What we checked

On December 20, 2026 we ran the discovery command with the Linux x64 release of OpenCode 1.19.6 and a dummy key. It printed `jarbird/sonnet`. We also checked the model ID in Jarbird’s public catalog. We did not run a billed OpenCode session for this example.

This example targets OpenCode v1. For v2 see the [provider migration guide](https://opencode.ai/docs/migrate-v1/#providers). To undo the test, remove the scratch configuration and clear the environment variable.
