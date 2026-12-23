/**
 * Zero-dependency stdio JSON-RPC 2.0 MCP server exposing:
 *   1. compare_model_prices
 *   2. diff_openrouter_bill
 *   3. check_relay_audit_status
 */

import readline from "node:readline";
import { FeedClient } from "./api.mjs";
import {
  checkRelayAuditStatus,
  compareModelPrices,
  diffOpenRouterBill,
  OPENROUTER_RELOAD_FEE_RATE,
} from "./pricing.mjs";
import {
  formatAuditMarkdown,
  formatBillDiffMarkdown,
  formatCompareMarkdown,
} from "./format.mjs";

export const SERVER_INFO = {
  name: "openrouter-bill-diff",
  version: "0.1.0",
};

const SUPPORTED_PROTOCOL_VERSIONS = ["2025-03-26", "2024-11-05"];

export const TOOL_DEFINITIONS = [
  {
    name: "compare_model_prices",
    description:
      "Compare live JarBird admitted relay spot rates against OpenRouter list prices and OpenRouter's 5.5% credit reload fee. Clearly flags models with no below-list relay route and includes relay privacy / ZDR (provider.zdr: true) disclosure.",
    inputSchema: {
      type: "object",
      properties: {
        model: {
          type: "string",
          description:
            "Optional canonical model ID or substring filter (e.g. 'anthropic/claude-sonnet-5.5', 'anthropic/claude-opus-5.6', 'gpt-6.3'). Omit to list all synchronous chat models.",
        },
        include_batch: {
          type: "boolean",
          description: "Include :batch SKUs (default false, since :batch models are not served on /api/v1/chat/completions).",
          default: false,
        },
        reload_fee_rate: {
          type: "number",
          description: "OpenRouter credit reload fee rate to model alongside pure list pricing (default 0.055 for 5.5%).",
          default: OPENROUTER_RELOAD_FEE_RATE,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "diff_openrouter_bill",
    description:
      "Parse an OpenRouter activity CSV or list of token-usage items and compute an itemized, cache-aware bill diff comparing OpenRouter list (+ optional 5.5% reload fee) vs JarBird spot rates with an optional ZDR (Zero Data Retention) split.",
    inputSchema: {
      type: "object",
      properties: {
        csv_or_items: {
          description:
            "Either an OpenRouter activity CSV string (headers like model,prompt_tokens,cached_tokens,completion_tokens[,cache_write_tokens_5m,recorded_usd,zdr]) OR an array of objects {model, prompt_tokens, cached_tokens?, cache_write_tokens?, completion_tokens?, recorded_usd?, zdr?}.",
          oneOf: [
            { type: "string" },
            {
              type: "array",
              items: {
                type: "object",
                properties: {
                  model: { type: "string" },
                  prompt_tokens: { type: "integer", minimum: 0 },
                  cached_tokens: { type: "integer", minimum: 0 },
                  cache_write_tokens: { type: "integer", minimum: 0 },
                  completion_tokens: { type: "integer", minimum: 0 },
                  recorded_usd: { type: ["number", "string"] },
                  zdr: { type: "boolean" },
                },
                required: ["model", "prompt_tokens", "completion_tokens"],
              },
            },
          ],
        },
        zdr_share: {
          type: "number",
          minimum: 0,
          maximum: 1,
          default: 0,
          description:
            "Fraction of non-flagged traffic routed with provider.zdr: true at list price (0.0 to 1.0, e.g. 0.25 for 25% sensitive/PII traffic).",
        },
        reload_fee_rate: {
          type: "number",
          minimum: 0,
          maximum: 1,
          default: OPENROUTER_RELOAD_FEE_RATE,
          description: "OpenRouter credit reload fee rate to show alongside pure list baseline (default 0.055).",
        },
      },
      required: ["csv_or_items"],
      additionalProperties: false,
    },
  },
  {
    name: "check_relay_audit_status",
    description:
      "Inspect live JarBird relay audit statuses (admitted, quarantined, banned) and last audit timestamps from https://jarbird.com/api/v1/sightings, optionally filtered to a specific model.",
    inputSchema: {
      type: "object",
      properties: {
        model: {
          type: "string",
          description:
            "Optional canonical model ID or substring (e.g. 'anthropic/claude-sonnet-5.5') to inspect per-model relay route admission and live quotes.",
        },
      },
      additionalProperties: false,
    },
  },
];

export class McpServer {
  constructor(options = {}) {
    this.client = options.client || new FeedClient(options.feedOptions);
  }

  async executeTool(name, args = {}) {
    if (name === "compare_model_prices") {
      const { sightings, models } = await this.client.getFeeds();
      const data = compareModelPrices(sightings, models, {
        model: args?.model ?? null,
        includeBatch: Boolean(args?.include_batch),
        reloadFeeRate: args?.reload_fee_rate ?? OPENROUTER_RELOAD_FEE_RATE,
      });
      return {
        text: formatCompareMarkdown(data),
        data,
      };
    }

    if (name === "diff_openrouter_bill") {
      if (!args || args.csv_or_items === undefined || args.csv_or_items === null) {
        throw new Error("Missing required argument: csv_or_items");
      }
      const { sightings, models } = await this.client.getFeeds();
      const data = diffOpenRouterBill(sightings, models, {
        csv_or_items: args.csv_or_items,
        zdr_share: args.zdr_share ?? 0,
        reload_fee_rate: args.reload_fee_rate ?? OPENROUTER_RELOAD_FEE_RATE,
      });
      return {
        text: formatBillDiffMarkdown(data),
        data,
      };
    }

    if (name === "check_relay_audit_status") {
      const sightings = await this.client.getSightings();
      const data = checkRelayAuditStatus(sightings, {
        model: args?.model ?? null,
      });
      return {
        text: formatAuditMarkdown(data),
        data,
      };
    }

    const err = new Error(`Unknown tool: ${name}`);
    err.code = -32601;
    throw err;
  }

  async handleMessage(message) {
    if (!message || typeof message !== "object" || message.jsonrpc !== "2.0") {
      return {
        jsonrpc: "2.0",
        id: message?.id ?? null,
        error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
      };
    }

    const { id, method, params } = message;
    const isNotification = id === undefined;

    if (method === "notifications/initialized" || method === "notifications/cancelled") {
      return null;
    }

    if (method === "initialize") {
      const requestedVersion = params?.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
        ? requestedVersion
        : SUPPORTED_PROTOCOL_VERSIONS[0];
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: SERVER_INFO,
        },
      };
    }

    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }

    if (method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: { tools: TOOL_DEFINITIONS },
      };
    }

    if (method === "tools/call") {
      const toolName = params?.name;
      const toolArgs = params?.arguments ?? {};
      if (!toolName || typeof toolName !== "string") {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Missing tool name in tools/call" },
        };
      }
      try {
        const { text, data } = await this.executeTool(toolName, toolArgs);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text }],
            structuredContent: data,
            isError: false,
          },
        };
      } catch (err) {
        if (err?.code === -32601) {
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: err.message },
          };
        }
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: `Error: ${err?.message || String(err)}` }],
            isError: true,
          },
        };
      }
    }

    if (isNotification) return null;
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  }

  startStdio({ input = process.stdin, output = process.stdout } = {}) {
    const rl = readline.createInterface({ input, crlfDelay: Infinity });
    rl.on("line", async (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        output.write(
          JSON.stringify({
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: "Parse error" },
          }) + "\n"
        );
        return;
      }
      const response = await this.handleMessage(parsed);
      if (response) {
        output.write(JSON.stringify(response) + "\n");
      }
    });
    return rl;
  }
}
