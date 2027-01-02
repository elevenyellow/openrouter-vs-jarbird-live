import test from "node:test";
import assert from "node:assert/strict";
import {
  JARBIRD_OPENAI_BASE_URL,
  createDualLaneConfig,
  requiresZdrLane,
} from "./jarbird-agentkit-router.mjs";

test("public AgentKit market-research turns omit zdr override and point at Jarbird", () => {
  assert.equal(requiresZdrLane({ toolNames: ["get_balance", "fetch_pool_apy"] }), false);
  const cfg = createDualLaneConfig({
    apiKey: "sk-jb-test",
    model: "anthropic/claude-sonnet-5.6",
    toolNames: ["get_balance", "fetch_pool_apy"],
  });
  assert.equal(cfg.configuration.baseURL, JARBIRD_OPENAI_BASE_URL);
  assert.equal(cfg.configuration.maxRetries, 0);
  assert.equal(cfg.modelKwargs, undefined);
});

test("wallet signing and transfer tools automatically force provider.zdr = true", () => {
  assert.equal(requiresZdrLane({ toolNames: ["erc20_transfer"] }), true);
  assert.equal(requiresZdrLane({ toolNames: ["sign_typed_data"] }), true);
  const cfg = createDualLaneConfig({
    apiKey: "sk-jb-test",
    model: "anthropic/claude-opus-5.6",
    toolNames: ["get_balance", "erc20_transfer"],
  });
  assert.deepEqual(cfg.modelKwargs, { provider: { zdr: true } });
});

test("explicit sensitive flag always forces provider.zdr = true", () => {
  const cfg = createDualLaneConfig({ apiKey: "sk-jb-test", sensitive: true });
  assert.deepEqual(cfg.modelKwargs, { provider: { zdr: true } });
});
