import test from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { runCli } from "../bin/cli.mjs";
import { createMockClient } from "./fixtures.mjs";

function captureStream() {
  let buf = "";
  const stream = new Writable({
    write(chunk, _enc, cb) {
      buf += chunk.toString("utf8");
      cb();
    },
  });
  return { stream, text: () => buf };
}

test("CLI compare, diff, and audit commands return clean JSON and Markdown", async () => {
  const client = createMockClient();

  const c1 = captureStream();
  const code1 = await runCli(["compare", "anthropic/claude-sonnet-5.5", "--json"], {
    client,
    stdout: c1.stream,
  });
  assert.equal(code1, 0);
  const parsed1 = JSON.parse(c1.text());
  assert.equal(parsed1.models[0].best_route, "kestrel");

  const c2 = captureStream();
  const code2 = await runCli(
    [
      "diff",
      "--items",
      JSON.stringify([
        { model: "openai/gpt-6.3-astra", prompt_tokens: 100000, cached_tokens: 50000, completion_tokens: 2000 },
      ]),
      "--zdr-share",
      "0.5",
      "--json",
    ],
    { client, stdout: c2.stream }
  );
  assert.equal(code2, 0);
  const parsed2 = JSON.parse(c2.text());
  assert.equal(parsed2.priced_rows, 1);
  assert.equal(parsed2.zdr_share, 0.5);

  const c3 = captureStream();
  const code3 = await runCli(["audit", "anthropic/claude-sonnet-5.5"], {
    client,
    stdout: c3.stream,
  });
  assert.equal(code3, 0);
  assert.match(c3.text(), /kestrel/);
  assert.match(c3.text(), /quarantined/);
});
