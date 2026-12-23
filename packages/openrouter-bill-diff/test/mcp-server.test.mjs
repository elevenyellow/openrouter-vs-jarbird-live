import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { McpServer } from "../src/mcp-server.mjs";
import { createMockClient } from "./fixtures.mjs";

test("MCP server handles initialize, tools/list, all 3 tools/call, and JSON-RPC errors over stdio", async () => {
  const server = new McpServer({ client: createMockClient() });
  const input = new PassThrough();
  const output = new PassThrough();

  const responses = [];
  let buffer = "";
  output.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    let idx;
    while ((idx = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line) responses.push(JSON.parse(line));
    }
  });

  const rl = server.startStdio({ input, output });

  const send = (msg) => input.write(JSON.stringify(msg) + "\n");

  send({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
  });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "compare_model_prices", arguments: { model: "anthropic/claude-opus-5.6" } },
  });
  send({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: {
      name: "diff_openrouter_bill",
      arguments: {
        csv_or_items: [
          { model: "anthropic/claude-sonnet-5.5", prompt_tokens: 10000, cached_tokens: 8000, completion_tokens: 500 },
        ],
        zdr_share: 0.2,
      },
    },
  });
  send({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name: "check_relay_audit_status", arguments: { model: "anthropic/claude-sonnet-5.5" } },
  });
  send({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "nonexistent_tool", arguments: {} } });
  send({ jsonrpc: "2.0", id: 7, method: "ping" });

  input.end();
  await new Promise((resolve) => rl.on("close", resolve));
  // Allow pending async line handlers to flush
  await new Promise((resolve) => setTimeout(resolve, 30));

  const byId = new Map(responses.map((r) => [r.id, r]));

  assert.equal(byId.get(1).result.protocolVersion, "2025-03-26");
  assert.equal(byId.get(1).result.serverInfo.name, "openrouter-bill-diff");

  const toolNames = byId.get(2).result.tools.map((t) => t.name);
  assert.deepEqual(toolNames, [
    "compare_model_prices",
    "diff_openrouter_bill",
    "check_relay_audit_status",
  ]);

  const compareRes = byId.get(3).result;
  assert.equal(compareRes.isError, false);
  assert.equal(compareRes.structuredContent.models[0].has_below_list_route, false);
  assert.match(compareRes.content[0].text, /list-only/);

  const diffRes = byId.get(4).result;
  assert.equal(diffRes.isError, false);
  assert.equal(diffRes.structuredContent.priced_rows, 1);
  assert.ok(diffRes.structuredContent.totals.zdr_list_portion_usd > 0);

  const auditRes = byId.get(5).result;
  assert.equal(auditRes.isError, false);
  assert.equal(auditRes.structuredContent.models[0].admitted_route_count, 2);

  assert.equal(byId.get(6).error.code, -32601);
  assert.deepEqual(byId.get(7).result, {});
});
