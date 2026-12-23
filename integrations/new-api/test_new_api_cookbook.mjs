import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildChannelPayload, filterChatModels } from "./generate_channel.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = path.join(DIR, "channel-template.json");

test("channel-template.json defines spot and ZDR lanes with JarBird base_url and no real keys", () => {
  const raw = fs.readFileSync(TEMPLATE_PATH, "utf8");
  assert.doesNotMatch(raw, /jb_[a-zA-Z0-9]{16,}/);
  const parsed = JSON.parse(raw);
  assert.equal(parsed.channels.length, 2);

  const spot = parsed.channels.find((c) => c.privacy_lane === "discount_relay");
  const zdr = parsed.channels.find((c) => c.privacy_lane === "zdr_list");
  assert.ok(spot && zdr);
  assert.equal(spot.base_url, "https://jarbird.com/api/v1");
  assert.equal(zdr.base_url, "https://jarbird.com/api/v1");
  assert.equal(spot.param_override, null);
  assert.deepEqual(JSON.parse(zdr.param_override), { provider: { zdr: true } });
  assert.doesNotMatch(spot.models, /:batch/);
});

test("filterChatModels excludes :batch and non-chat endpoints, and buildChannelPayload sets ZDR override", () => {
  const ids = filterChatModels({
    data: [
      { id: "anthropic/claude-sonnet-5.5", endpoints: ["/api/v1/chat/completions"] },
      { id: "anthropic/claude-sonnet-5.5:batch", endpoints: ["/api/v1/batches"] },
      { id: "openai/gpt-6.3-astra", endpoints: ["/api/v1/chat/completions", "/api/v1/responses"] },
      { id: "openai/batch-only", endpoints: ["/api/v1/batches"] },
    ],
  });
  assert.deepEqual(ids, ["anthropic/claude-sonnet-5.5", "openai/gpt-6.3-astra"]);

  const zdrChan = buildChannelPayload(ids, { zdr: true });
  assert.equal(zdrChan.group, "zdr");
  assert.deepEqual(JSON.parse(zdrChan.param_override), { provider: { zdr: true } });
  assert.equal(zdrChan.model_count, 2);
});
