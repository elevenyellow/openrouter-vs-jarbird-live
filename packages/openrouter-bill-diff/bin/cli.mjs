#!/usr/bin/env node
/**
 * openrouter-bill-diff — CLI for live JarBird vs OpenRouter price comparisons,
 * cache-aware OpenRouter bill diffs, relay audit checks, and stdio MCP mode.
 */

import fs from "node:fs";
import { FeedClient } from "../src/api.mjs";
import {
  checkRelayAuditStatus,
  compareModelPrices,
  diffOpenRouterBill,
  OPENROUTER_RELOAD_FEE_RATE,
} from "../src/pricing.mjs";
import {
  formatAuditMarkdown,
  formatBillDiffMarkdown,
  formatCompareMarkdown,
} from "../src/format.mjs";
import { McpServer } from "../src/mcp-server.mjs";

function usage() {
  return `openrouter-bill-diff — Live JarBird vs OpenRouter price & bill-diff CLI + MCP server

Usage:
  openrouter-bill-diff compare [model] [--include-batch] [--reload-fee 0.055] [--json]
  openrouter-bill-diff diff (--csv <path> | --items <json>) [--zdr-share 0.0] [--reload-fee 0.055] [--json]
  openrouter-bill-diff audit [model] [--json]
  openrouter-bill-diff mcp

Environment overrides (optional):
  JARBIRD_SIGHTINGS_URL   Custom sightings feed URL (default: https://jarbird.com/api/v1/sightings)
  JARBIRD_MODELS_URL      Custom models feed URL    (default: https://jarbird.com/api/v1/models?limit=1000)

No API key required. Uses public JarBird feeds.
Relay privacy: Ordinary relays may log prompts. Use {"provider": {"zdr": true}} for ZDR routes at list price.`;
}

function parseFlags(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      const key = token.slice(2);
      if (key.includes("=")) {
        const [k, v] = key.split("=", 2);
        flags[k] = v;
      } else if (["json", "include-batch", "help", "version"].includes(key)) {
        flags[key] = true;
      } else {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) {
          throw new Error(`Flag --${key} requires a value.`);
        }
        flags[key] = next;
        i += 1;
      }
    } else if (token === "-h") {
      flags.help = true;
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

export async function runCli(argv = process.argv.slice(2), options = {}) {
  const stdout = options.stdout || process.stdout;
  const stderr = options.stderr || process.stderr;
  const client = options.client || new FeedClient();

  const { positionals, flags } = parseFlags(argv);
  const command = positionals[0];

  if (!command || flags.help || command === "help") {
    stdout.write(usage() + "\n");
    return 0;
  }

  if (flags.version || command === "version") {
    stdout.write("openrouter-bill-diff 0.1.0\n");
    return 0;
  }

  if (command === "mcp") {
    const server = new McpServer({ client });
    server.startStdio();
    return 0;
  }

  try {
    if (command === "compare") {
      const model = positionals[1] || flags.model || null;
      const reloadFeeRate = flags["reload-fee"] !== undefined
        ? Number(flags["reload-fee"])
        : OPENROUTER_RELOAD_FEE_RATE;
      const { sightings, models } = await client.getFeeds();
      const result = compareModelPrices(sightings, models, {
        model,
        includeBatch: Boolean(flags["include-batch"]),
        reloadFeeRate,
      });
      stdout.write(flags.json ? JSON.stringify(result, null, 2) + "\n" : formatCompareMarkdown(result) + "\n");
      return 0;
    }

    if (command === "diff") {
      let csvOrItems;
      if (flags.csv) {
        csvOrItems = fs.readFileSync(flags.csv, "utf8");
      } else if (flags.items) {
        csvOrItems = JSON.parse(flags.items);
      } else {
        throw new Error("Supply either --csv <path> or --items '<json-array>'.");
      }
      const zdrShare = flags["zdr-share"] !== undefined ? Number(flags["zdr-share"]) : 0;
      const reloadFeeRate = flags["reload-fee"] !== undefined
        ? Number(flags["reload-fee"])
        : OPENROUTER_RELOAD_FEE_RATE;
      const { sightings, models } = await client.getFeeds();
      const result = diffOpenRouterBill(sightings, models, {
        csv_or_items: csvOrItems,
        zdr_share: zdrShare,
        reload_fee_rate: reloadFeeRate,
      });
      stdout.write(flags.json ? JSON.stringify(result, null, 2) + "\n" : formatBillDiffMarkdown(result) + "\n");
      return 0;
    }

    if (command === "audit") {
      const model = positionals[1] || flags.model || null;
      const sightings = await client.getSightings();
      const result = checkRelayAuditStatus(sightings, { model });
      stdout.write(flags.json ? JSON.stringify(result, null, 2) + "\n" : formatAuditMarkdown(result) + "\n");
      return 0;
    }

    stderr.write(`Unknown command: ${command}\n\n${usage()}\n`);
    return 2;
  } catch (err) {
    stderr.write(`Error: ${err?.message || String(err)}\n`);
    return 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().then((code) => {
    if (code !== 0) process.exitCode = code;
  });
}
