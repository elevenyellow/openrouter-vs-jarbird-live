import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Writable } from "node:stream";
import {
  auditLocalAgentBill,
  formatLocalAuditMarkdown,
  formatLocalAuditTerminal,
  normalizeLocalModelId,
  scanClaudeCodeSessions,
  scanCodexSessions,
} from "../src/local-audit.mjs";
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

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "openrouter-bill-diff-test-"));
}

const RICH_SIGHTINGS = {
  prices_as_of: "2026-12-31T06:17:14Z",
  markup_rate: "0",
  birds: [
    { name: "pipit", status: "admitted", last_audit_at: "2026-12-30T15:00:00Z" },
    { name: "linnet", status: "admitted", last_audit_at: "2026-12-30T14:00:00Z" },
  ],
  models: [
    {
      id: "anthropic/claude-opus-5.6",
      name: "Anthropic: Claude Opus 5.6",
      list_pricing: {
        prompt: "0.000004",
        completion: "0.00002",
        input_cache_read: "0.0000002",
        input_cache_write: "0.000005",
      },
      birds: [
        {
          name: "pipit",
          status: "admitted",
          pricing: {
            prompt: "0.000001749",
            completion: "0.000008745",
            input_cache_read: "0.00000008745",
            input_cache_write: "0.00000218625",
          },
        },
      ],
    },
    {
      id: "anthropic/claude-sonnet-5.6",
      name: "Anthropic: Claude Sonnet 5.6",
      list_pricing: {
        prompt: "0.000002",
        completion: "0.00001",
        input_cache_read: "0.0000001",
        input_cache_write: "0.0000025",
      },
      birds: [
        {
          name: "pipit",
          status: "admitted",
          pricing: {
            prompt: "0.000000875",
            completion: "0.000004375",
            input_cache_read: "0.00000004375",
            input_cache_write: "0.00000109375",
          },
        },
      ],
    },
    {
      id: "anthropic/claude-haiku-5.5",
      name: "Anthropic: Claude Haiku 5.5",
      list_pricing: {
        prompt: "0.0000001",
        completion: "0.0000005",
        input_cache_read: "0.00000001",
        input_cache_write: "0.000000125",
      },
      birds: [
        {
          name: "linnet",
          status: "admitted",
          pricing: {
            prompt: "0.000000072",
            completion: "0.00000036",
            input_cache_read: "0.0000000072",
            input_cache_write: "0.00000009",
          },
        },
      ],
    },
    {
      id: "openai/gpt-6.3-astra",
      name: "OpenAI: GPT-6.3 Astra",
      list_pricing: {
        prompt: "0.000008",
        completion: "0.00004",
        input_cache_read: "0.0000004",
      },
      birds: [
        {
          name: "linnet",
          status: "admitted",
          pricing: {
            prompt: "0.000004",
            completion: "0.00002",
            input_cache_read: "0.0000002",
          },
        },
      ],
    },
  ],
};

function createRichClient() {
  return {
    async getSightings() {
      return RICH_SIGHTINGS;
    },
    async getModels() {
      return RICH_SIGHTINGS.models.map((m) => ({
        id: m.id,
        name: m.name,
        endpoints: ["/api/v1/chat/completions"],
      }));
    },
    async getFeeds() {
      return { sightings: RICH_SIGHTINGS, models: await this.getModels() };
    },
  };
}

test("normalizeLocalModelId maps Claude dated/dashed IDs and OpenAI IDs cleanly", () => {
  assert.equal(normalizeLocalModelId("claude-opus-5-6-20261221"), "anthropic/claude-opus-5.6");
  assert.equal(normalizeLocalModelId("claude-sonnet-5-6"), "anthropic/claude-sonnet-5.6");
  assert.equal(normalizeLocalModelId("claude-opus-4-8-20260715"), "anthropic/claude-opus-4.8");
  assert.equal(normalizeLocalModelId("anthropic/claude-haiku-5-5"), "anthropic/claude-haiku-5.5");
  assert.equal(normalizeLocalModelId("gpt-6.3-astra"), "openai/gpt-6.3-astra");
  assert.equal(normalizeLocalModelId("<synthetic>"), null);
  assert.equal(normalizeLocalModelId(""), null);
});

test("scanClaudeCodeSessions parses cache tokens, deduplicates streamed requestIds, filters --days, and skips malformed JSONL", () => {
  const dir = makeTempDir();
  try {
    const projectDir = path.join(dir, "my-app");
    fs.mkdirSync(projectDir, { recursive: true });
    const now = new Date("2026-12-31T06:00:00Z");

    const lines = [
      // Malformed line should be skipped gracefully
      "{not-valid-json",
      // Streamed chunk 1 for req_1 (partial output)
      JSON.stringify({
        type: "assistant",
        timestamp: "2026-12-30T10:00:00Z",
        requestId: "req_1",
        message: {
          id: "msg_1",
          model: "claude-opus-5-6-20261221",
          content: [{ type: "text", text: "TOP SECRET PROMPT NEVER READ" }],
          usage: {
            input_tokens: 1000,
            cache_read_input_tokens: 40000,
            cache_creation_input_tokens: 5000,
            output_tokens: 50,
          },
        },
      }),
      // Streamed chunk 2 for req_1 (final output -> replaces chunk 1, no double count!)
      JSON.stringify({
        type: "assistant",
        timestamp: "2026-12-30T10:00:02Z",
        requestId: "req_1",
        message: {
          id: "msg_1",
          model: "claude-opus-5-6-20261221",
          usage: {
            input_tokens: 1000,
            cache_read_input_tokens: 40000,
            cache_creation_input_tokens: 5000,
            output_tokens: 800,
          },
        },
      }),
      // Second recent turn on Sonnet 5.6
      JSON.stringify({
        type: "assistant",
        timestamp: "2026-12-25T12:00:00Z",
        requestId: "req_2",
        message: {
          id: "msg_2",
          model: "claude-sonnet-5-6",
          usage: {
            input_tokens: 2000,
            cache_read_input_tokens: 20000,
            cache_creation_input_tokens: 3000,
            output_tokens: 1200,
          },
        },
      }),
      // Old turn outside 30-day window -> must be excluded
      JSON.stringify({
        type: "assistant",
        timestamp: "2026-10-01T12:00:00Z",
        requestId: "req_old",
        message: {
          id: "msg_old",
          model: "claude-opus-5-6",
          usage: {
            input_tokens: 99999,
            output_tokens: 99999,
          },
        },
      }),
    ];

    fs.writeFileSync(path.join(projectDir, "session-1.jsonl"), lines.join("\n") + "\n");

    const scan = scanClaudeCodeSessions({ baseDir: dir, days: 30, now });
    assert.equal(scan.base_dir_exists, true);
    assert.equal(scan.files_scanned, 1);
    assert.equal(scan.sessions_with_usage, 1);
    assert.equal(scan.requests_counted, 2);
    assert.equal(scan.skipped_malformed_lines, 1);

    const opus = scan.items.find((i) => i.model === "anthropic/claude-opus-5.6");
    assert.deepEqual(opus, {
      model: "anthropic/claude-opus-5.6",
      prompt_tokens: 46000,
      cached_tokens: 40000,
      cache_write_tokens: 5000,
      completion_tokens: 800,
    });

    const sonnet = scan.items.find((i) => i.model === "anthropic/claude-sonnet-5.6");
    assert.deepEqual(sonnet, {
      model: "anthropic/claude-sonnet-5.6",
      prompt_tokens: 25000,
      cached_tokens: 20000,
      cache_write_tokens: 3000,
      completion_tokens: 1200,
    });

    // Verify full audit math & zero leaked prompt text
    const audit = auditLocalAgentBill(RICH_SIGHTINGS, [], { baseDir: dir, days: 30, now });
    assert.equal(audit.empty, false);
    assert.equal(audit.itemized.length, 2);
    assert.ok(audit.totals.savings_vs_list_usd > 0);
    assert.ok(audit.totals.savings_vs_openrouter_plus_fee_usd > audit.totals.savings_vs_list_usd);

    const md = formatLocalAuditMarkdown(audit);
    assert.match(md, /ANTHROPIC_BASE_URL/);
    assert.match(md, /X-Jarbird-ZDR: true/);
    assert.doesNotMatch(md, /TOP SECRET PROMPT/);

    const term = formatLocalAuditTerminal(audit);
    assert.match(term, /SAVINGS RECEIPT/);
    assert.match(term, /https:\/\/jarbird\.com\/anthropic/);
    assert.doesNotMatch(term, /TOP SECRET PROMPT/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scanCodexSessions parses Codex JSONL token_count events cleanly", () => {
  const dir = makeTempDir();
  try {
    const now = new Date("2026-12-31T06:00:00Z");
    const lines = [
      JSON.stringify({ type: "turn_context", payload: { model: "gpt-6.3-astra" } }),
      "{broken",
      JSON.stringify({
        type: "event_msg",
        timestamp: "2026-12-30T18:00:00Z",
        payload: {
          type: "token_count",
          info: {
            last_token_usage: {
              input_tokens: 100000,
              cached_input_tokens: 60000,
              output_tokens: 4000,
              reasoning_output_tokens: 1000,
            },
          },
        },
      }),
    ];
    fs.writeFileSync(path.join(dir, "codex-1.jsonl"), lines.join("\n"));

    const scan = scanCodexSessions({ baseDir: dir, days: 30, now });
    assert.equal(scan.requests_counted, 1);
    assert.equal(scan.skipped_malformed_lines, 1);
    assert.deepEqual(scan.items[0], {
      model: "openai/gpt-6.3-astra",
      prompt_tokens: 100000,
      cached_tokens: 60000,
      cache_write_tokens: 0,
      completion_tokens: 5000,
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI --claude-code handles empty dir, --demo, --days, --markdown, and --json cleanly", async () => {
  const client = createRichClient();
  const emptyDir = makeTempDir();
  try {
    // 1. Empty directory
    const cEmpty = captureStream();
    const codeEmpty = await runCli(["--claude-code", "--dir", emptyDir], {
      client,
      stdout: cEmpty.stream,
    });
    assert.equal(codeEmpty, 0);
    assert.match(cEmpty.text(), /No Claude Code JSONL usage found/);
    assert.match(cEmpty.text(), /--demo/);

    // 2. --demo terminal receipt
    const cDemo = captureStream();
    const codeDemo = await runCli(["--claude-code", "--demo", "--days", "30"], {
      client,
      stdout: cDemo.stream,
    });
    assert.equal(codeDemo, 0);
    assert.match(cDemo.text(), /30-DAY CLAUDE CODE SAVINGS RECEIPT \[DEMO\]/);
    assert.match(cDemo.text(), /anthropic\/claude-opus-5\.6/);
    assert.match(cDemo.text(), /ANTHROPIC_BASE_URL="https:\/\/jarbird\.com\/anthropic"/);

    // 3. --demo --markdown
    const cMd = captureStream();
    const codeMd = await runCli(["--claude-code", "--demo", "--markdown", "--zdr-share", "0.2"], {
      client,
      stdout: cMd.stream,
    });
    assert.equal(codeMd, 0);
    assert.match(cMd.text(), /\| Model \| Input/);
    assert.match(cMd.text(), /ZDR Split \(20%\)/);

    // 4. --demo --json --days 7
    const cJson = captureStream();
    const codeJson = await runCli(["--claude-code", "--demo", "--days", "7", "--json"], {
      client,
      stdout: cJson.stream,
    });
    assert.equal(codeJson, 0);
    const parsed = JSON.parse(cJson.text());
    assert.equal(parsed.is_demo, true);
    assert.equal(parsed.days, 7);
    assert.equal(parsed.itemized.length, 3);
    assert.ok(parsed.totals.savings_vs_list_pct > 50);

    // 5. Fallback mock client compatibility check
    const cMock = captureStream();
    const codeMock = await runCli(["--version"], {
      client: createMockClient(),
      stdout: cMock.stream,
    });
    assert.equal(codeMock, 0);
    assert.match(cMock.text(), /0\.2\.1/);
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});
