# Check a Jarbird model in Postman

Does one endpoint advertise both tool calls and structured output? This collection checks a model an OpenRouter client might use. A single run sends three HTTPS GET requests to Jarbird. It needs no API key, sends no prompt and runs no inference.

## Run the collection

1. In [Postman Import](https://learning.postman.com/docs/getting-started/importing-and-exporting/importing-data/), paste this URL or choose the [local collection file](../../site/catalog.postman_collection.json).

   ```text
   https://elevenyellow.github.io/openrouter-vs-jarbird-live/catalog.postman_collection.json
   ```

2. Open **Jarbird model discovery for OpenRouter clients**. Leave **No Auth** selected. The requests use fixed addresses, disable the cookie jar and turn off automatic redirects. No environment is needed.
3. Run the collection once. Open the last request’s **Test Results** to see how many endpoints advertise both parameters.

## Read the results

The first two requests filter for `tools` and text output. Each page holds at most one model ID. The second request advances `offset` on the original HTTPS endpoint. It never follows `links.next`. The catalogue can change between requests, and an empty page is valid.

The last request checks `anthropic/claude-sonnet-5.5` independently of page order. Look under `data.endpoints` for `tools` and `structured_outputs` in the **same** `supported_parameters` array. For example, if one entry lists only tools and another lists only structured output, the test reports zero matches and fails. A 404 means the ID is unknown or ambiguous. An HTTP or response format error leaves the check incomplete.

A match describes advertised support. It cannot predict the route, success or price of a particular completion. The [OpenRouter migration guide](https://jarbird.com/docs/openrouter-migration/) explains how to inspect a request receipt before moving traffic. Live completions can incur charges.

To check the file structure offline with Node.js 22, run `node --test examples/postman/test.mjs` from the repository root. This check reads the JSON without executing its scripts or contacting Jarbird.
