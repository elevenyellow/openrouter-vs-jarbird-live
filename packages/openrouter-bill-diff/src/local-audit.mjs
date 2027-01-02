/**
 * 100% local, zero-telemetry Claude Code & Codex session log bill auditor.
 * Reads ONLY numeric token usage counters and model names from local JSONL
 * transcripts — NEVER reads, logs, stores, or transmits prompts or code.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { diffOpenRouterBill, OPENROUTER_RELOAD_FEE_RATE } from "./pricing.mjs";

export const CLAUDE_CODE_SETUP_LINES = [
  'export ANTHROPIC_BASE_URL="https://jarbird.com/anthropic"',
  'export ANTHROPIC_API_KEY="jb_your_key_here" # https://jarbird.com/app/signup',
];

export const LOCAL_AUDIT_DISCLOSURE =
  "Honest disclosure: 0% beta markup capped at OpenRouter list + 0% deposit fee on Base/Polygon/Arbitrum USDC " +
  "(vs OpenRouter's 5.5% card reload fee). Savings estimates assume matched prompt-cache hit rates across routes. " +
  "Ordinary audited discount relays may observe prompts; pass header X-Jarbird-ZDR: true (or provider.zdr: true on /api/v1) " +
  "to pin sensitive requests to OpenRouter Zero Data Retention at list price (https://jarbird.com/safety/).";

/**
 * Normalize raw Anthropic / OpenAI / OpenRouter local model identifiers
 * (e.g. "claude-opus-5-6-20261221", "claude-sonnet-5-6", "gpt-6.3-astra")
 * into canonical Jarbird / OpenRouter IDs ("anthropic/claude-opus-5.6").
 */
export function normalizeLocalModelId(rawModel) {
  if (!rawModel || typeof rawModel !== "string") return null;
  let m = rawModel.trim();
  if (!m || m.startsWith("<") || m === "synthetic") return null;

  // Strip optional openrouter/ wrapper
  if (m.toLowerCase().startsWith("openrouter/")) {
    m = m.slice("openrouter/".length);
  }

  let vendor = "";
  let slug = m;
  if (m.includes("/")) {
    const idx = m.indexOf("/");
    vendor = m.slice(0, idx).toLowerCase();
    slug = m.slice(idx + 1);
  }

  const lowerSlug = slug.toLowerCase();

  // Strip trailing YYYYMMDD date snapshots (e.g. -20261221 or -20251001)
  let clean = lowerSlug.replace(/-\d{8}$/, "");
  // Strip optional -latest suffix
  clean = clean.replace(/-latest$/, "");

  if (!vendor) {
    if (clean.startsWith("claude-")) {
      vendor = "anthropic";
    } else if (/^(gpt-|o[1-9]|codex-)/.test(clean)) {
      vendor = "openai";
    } else if (clean.startsWith("gemini-")) {
      vendor = "google";
    }
  }

  if (vendor === "anthropic" || clean.startsWith("claude-")) {
    vendor = "anthropic";
    // Convert claude-<family>-<major>-<minor> -> claude-<family>-<major>.<minor>
    // e.g. claude-opus-5-6 -> claude-opus-5.6, claude-sonnet-4-5 -> claude-sonnet-4.5
    clean = clean.replace(/^(claude-[a-z]+-\d+)-(\d+)$/, "$1.$2");
    // Handle legacy Anthropic ordering claude-3-7-sonnet -> claude-3.7-sonnet
    clean = clean.replace(/^claude-(\d+)-(\d+)-([a-z]+)$/, "claude-$1.$2-$3");
  }

  return vendor ? `${vendor}/${clean}` : clean;
}

function walkJsonlFiles(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJsonlFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      out.push(full);
    }
  }
  return out;
}

function toNonNegInt(val) {
  if (val === null || val === undefined || val === "") return 0;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function parseTimestampMs(raw, fallbackMs) {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === "string" && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackMs;
}

/**
 * Scan local Claude Code JSONL transcripts (~/.claude/projects/**\/*.jsonl).
 * Deduplicates streaming chunk updates per (requestId / message.id) so token
 * usage is never double-counted. Reads ONLY model + numeric usage fields.
 */
export function scanClaudeCodeSessions(options = {}) {
  const baseDir = options.baseDir || path.join(os.homedir(), ".claude", "projects");
  const days = Number.isFinite(Number(options.days)) && Number(options.days) > 0 ? Number(options.days) : 30;
  const nowMs = options.now instanceof Date ? options.now.getTime() : Number(options.now || Date.now());
  const cutoffMs = nowMs - days * 86_400_000;

  const dirExists = fs.existsSync(baseDir);
  const files = dirExists ? walkJsonlFiles(baseDir) : [];

  let skippedMalformed = 0;
  let sessionsWithUsage = 0;
  const turns = [];

  for (const filePath of files) {
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      continue;
    }
    // Fast skip files untouched before cutoff
    if (stat.mtimeMs < cutoffMs) continue;

    let rawText;
    try {
      rawText = fs.readFileSync(filePath, "utf8");
    } catch {
      continue;
    }

    // Deduplicate streamed partial updates within a file by requestId or message.id
    const byTurnKey = new Map();
    let anonymousIdx = 0;

    for (const line of rawText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let obj;
      try {
        obj = JSON.parse(trimmed);
      } catch {
        skippedMalformed += 1;
        continue;
      }
      if (!obj || typeof obj !== "object") continue;

      const msg = obj.message && typeof obj.message === "object" ? obj.message : null;
      const usage = (msg && msg.usage) || obj.usage;
      const rawModel = (msg && msg.model) || obj.model;
      if (!usage || typeof usage !== "object" || !rawModel) continue;

      const tsMs = parseTimestampMs(obj.timestamp ?? obj.createdAt ?? msg?.timestamp, stat.mtimeMs);
      if (tsMs < cutoffMs) continue;

      const model = normalizeLocalModelId(rawModel);
      if (!model) continue;

      const uncachedIn = toNonNegInt(usage.input_tokens ?? usage.prompt_tokens);
      const cacheRead = toNonNegInt(usage.cache_read_input_tokens ?? usage.cached_tokens);
      const cacheWrite = toNonNegInt(
        usage.cache_creation_input_tokens ??
          usage.cache_write_tokens ??
          (usage.cache_creation &&
            (toNonNegInt(usage.cache_creation.ephemeral_5m_input_tokens) +
              toNonNegInt(usage.cache_creation.ephemeral_1h_input_tokens)))
      );
      const output = toNonNegInt(usage.output_tokens ?? usage.completion_tokens);

      const totalPrompt = uncachedIn + cacheRead + cacheWrite;
      if (totalPrompt === 0 && output === 0) continue;

      const turnKey =
        obj.requestId ||
        obj.request_id ||
        msg?.id ||
        obj.uuid ||
        `anon:${anonymousIdx++}`;

      const prev = byTurnKey.get(turnKey);
      // Keep the latest / highest-output snapshot for streamed turns
      if (
        !prev ||
        output > prev.completion_tokens ||
        (output === prev.completion_tokens && totalPrompt >= prev.prompt_tokens)
      ) {
        byTurnKey.set(turnKey, {
          model,
          prompt_tokens: totalPrompt,
          cached_tokens: cacheRead,
          cache_write_tokens: cacheWrite,
          completion_tokens: output,
        });
      }
    }

    if (byTurnKey.size > 0) {
      sessionsWithUsage += 1;
      for (const turn of byTurnKey.values()) {
        turns.push(turn);
      }
    }
  }

  return {
    source: "claude-code",
    base_dir_exists: dirExists,
    files_scanned: files.length,
    sessions_with_usage: sessionsWithUsage,
    requests_counted: turns.length,
    skipped_malformed_lines: skippedMalformed,
    days,
    items: turns,
  };
}

/**
 * Scan local Codex CLI JSONL session logs (~/.codex/sessions/**\/*.jsonl).
 * Reads ONLY model names and numeric token_count counters.
 */
export function scanCodexSessions(options = {}) {
  const baseDir = options.baseDir || path.join(os.homedir(), ".codex", "sessions");
  const days = Number.isFinite(Number(options.days)) && Number(options.days) > 0 ? Number(options.days) : 30;
  const nowMs = options.now instanceof Date ? options.now.getTime() : Number(options.now || Date.now());
  const cutoffMs = nowMs - days * 86_400_000;

  const dirExists = fs.existsSync(baseDir);
  const files = dirExists ? walkJsonlFiles(baseDir) : [];

  let skippedMalformed = 0;
  let sessionsWithUsage = 0;
  const turns = [];

  for (const filePath of files) {
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      continue;
    }
    if (stat.mtimeMs < cutoffMs) continue;

    let rawText;
    try {
      rawText = fs.readFileSync(filePath, "utf8");
    } catch {
      continue;
    }

    let currentModel = "openai/gpt-6.3-astra";
    let prevTotalIn = 0;
    let prevTotalCached = 0;
    let prevTotalOut = 0;
    let fileTurns = 0;

    for (const line of rawText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let obj;
      try {
        obj = JSON.parse(trimmed);
      } catch {
        skippedMalformed += 1;
        continue;
      }
      if (!obj || typeof obj !== "object") continue;

      const payload = obj.payload && typeof obj.payload === "object" ? obj.payload : {};
      if (obj.type === "turn_context" || obj.type === "session_meta") {
        const detected = normalizeLocalModelId(payload.model || obj.model);
        if (detected) currentModel = detected;
        continue;
      }

      if (obj.type === "event_msg" && payload.type === "token_count" && payload.info) {
        const tsMs = parseTimestampMs(obj.timestamp, stat.mtimeMs);
        if (tsMs < cutoffMs) continue;

        const last = payload.info.last_token_usage;
        const tot = payload.info.total_token_usage;
        let promptTokens = 0;
        let cachedTokens = 0;
        let completionTokens = 0;

        if (last && typeof last === "object") {
          promptTokens = toNonNegInt(last.input_tokens);
          cachedTokens = Math.min(promptTokens, toNonNegInt(last.cached_input_tokens));
          completionTokens =
            toNonNegInt(last.output_tokens) + toNonNegInt(last.reasoning_output_tokens);
        } else if (tot && typeof tot === "object") {
          const tIn = toNonNegInt(tot.input_tokens);
          const tCached = toNonNegInt(tot.cached_input_tokens);
          const tOut = toNonNegInt(tot.output_tokens) + toNonNegInt(tot.reasoning_output_tokens);
          promptTokens = Math.max(0, tIn - prevTotalIn);
          cachedTokens = Math.min(promptTokens, Math.max(0, tCached - prevTotalCached));
          completionTokens = Math.max(0, tOut - prevTotalOut);
          prevTotalIn = Math.max(prevTotalIn, tIn);
          prevTotalCached = Math.max(prevTotalCached, tCached);
          prevTotalOut = Math.max(prevTotalOut, tOut);
        }

        if (promptTokens > 0 || completionTokens > 0) {
          turns.push({
            model: currentModel,
            prompt_tokens: promptTokens,
            cached_tokens: cachedTokens,
            cache_write_tokens: 0,
            completion_tokens: completionTokens,
          });
          fileTurns += 1;
        }
      }
    }

    if (fileTurns > 0) sessionsWithUsage += 1;
  }

  return {
    source: "codex",
    base_dir_exists: dirExists,
    files_scanned: files.length,
    sessions_with_usage: sessionsWithUsage,
    requests_counted: turns.length,
    skipped_malformed_lines: skippedMalformed,
    days,
    items: turns,
  };
}

/**
 * Realistic synthetic 30-day heavy Claude Code fixture for --demo mode.
 * Scales linearly with `days`.
 */
export function buildDemoClaudeCodeScan(days = 30) {
  const safeDays = Number.isFinite(Number(days)) && Number(days) > 0 ? Number(days) : 30;
  const scale = safeDays / 30;
  const scaled = (n) => Math.max(1, Math.round(n * scale));

  const items = [
    // Heavy Claude Opus 5.6 debugging & architecture turns (320 reqs/30d)
    ...Array.from({ length: scaled(10) }, () => ({
      model: "anthropic/claude-opus-5.6",
      prompt_tokens: 4_800_000,
      cached_tokens: 3_900_000,
      cache_write_tokens: 420_000,
      completion_tokens: 380_000,
    })),
    // Daily Claude Sonnet 5.6 implementation & refactoring turns (1,180 reqs/30d)
    ...Array.from({ length: scaled(15) }, () => ({
      model: "anthropic/claude-sonnet-5.6",
      prompt_tokens: 6_200_000,
      cached_tokens: 5_200_000,
      cache_write_tokens: 480_000,
      completion_tokens: 520_000,
    })),
    // Fast Claude Haiku 5.5 subagent exploration & summaries (460 reqs/30d)
    ...Array.from({ length: scaled(5) }, () => ({
      model: "anthropic/claude-haiku-5.5",
      prompt_tokens: 3_000_000,
      cached_tokens: 2_100_000,
      cache_write_tokens: 250_000,
      completion_tokens: 320_000,
    })),
  ];

  return {
    source: "claude-code",
    is_demo: true,
    base_dir_exists: true,
    files_scanned: scaled(42),
    sessions_with_usage: scaled(38),
    requests_counted: scaled(1960),
    skipped_malformed_lines: 0,
    days: safeDays,
    items,
  };
}

/**
 * Run a complete local Claude Code / Codex bill audit against live Jarbird sightings.
 */
export function auditLocalAgentBill(sightings, modelsCatalog = [], options = {}) {
  const source = options.source === "codex" ? "codex" : "claude-code";
  const days = Number.isFinite(Number(options.days)) && Number(options.days) > 0 ? Number(options.days) : 30;
  const demo = Boolean(options.demo);
  const zdrShare = options.zdr_share ?? 0;
  const reloadFeeRate = options.reload_fee_rate ?? OPENROUTER_RELOAD_FEE_RATE;

  const scan = demo
    ? buildDemoClaudeCodeScan(days)
    : source === "codex"
      ? scanCodexSessions({ baseDir: options.baseDir, days, now: options.now })
      : scanClaudeCodeSessions({ baseDir: options.baseDir, days, now: options.now });

  if (scan.items.length === 0) {
    return {
      source,
      is_demo: demo,
      days: scan.days,
      prices_as_of: sightings.prices_as_of,
      markup_rate: sightings.markup_rate,
      reload_fee_rate: reloadFeeRate,
      zdr_share: zdrShare,
      empty: true,
      scan: {
        base_dir_exists: scan.base_dir_exists,
        files_scanned: scan.files_scanned,
        sessions_with_usage: scan.sessions_with_usage,
        requests_counted: 0,
        skipped_malformed_lines: scan.skipped_malformed_lines,
      },
      totals: null,
      itemized: [],
      unpriced_rows: [],
      setup: CLAUDE_CODE_SETUP_LINES,
      disclosure: LOCAL_AUDIT_DISCLOSURE,
    };
  }

  const diff = diffOpenRouterBill(sightings, modelsCatalog, {
    csv_or_items: scan.items,
    zdr_share: zdrShare,
    reload_fee_rate: reloadFeeRate,
  });

  return {
    source,
    is_demo: demo,
    days: scan.days,
    prices_as_of: diff.prices_as_of,
    markup_rate: diff.markup_rate,
    reload_fee_rate: diff.reload_fee_rate,
    zdr_share: diff.zdr_share,
    empty: false,
    scan: {
      base_dir_exists: scan.base_dir_exists,
      files_scanned: scan.files_scanned,
      sessions_with_usage: scan.sessions_with_usage,
      requests_counted: scan.requests_counted,
      skipped_malformed_lines: scan.skipped_malformed_lines,
    },
    totals: diff.totals,
    itemized: diff.itemized,
    unpriced_rows: diff.unpriced_rows,
    setup: CLAUDE_CODE_SETUP_LINES,
    disclosure: LOCAL_AUDIT_DISCLOSURE,
  };
}

function fmtUsd(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "N/A";
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtTok(n) {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function formatLocalAuditMarkdown(result) {
  const label = result.source === "codex" ? "Codex CLI" : "Claude Code";
  const demoTag = result.is_demo ? " (DEMO FIXTURE)" : "";
  const lines = [
    `## ${label} ${result.days}-Day Bill Audit — OpenRouter/List vs. Jarbird${demoTag}`,
    "",
    `- **Live Jarbird prices as of:** \`${result.prices_as_of}\` (\`${result.markup_rate}%\` beta markup)`,
    `- **Local telemetry:** 100% offline scan — zero prompts read or uploaded`,
    `- **Scanned:** ${result.scan.sessions_with_usage} sessions · ${result.scan.requests_counted.toLocaleString("en-US")} turns (${result.scan.files_scanned} JSONL files)`,
  ];

  if (result.empty) {
    lines.push(
      "",
      `No ${label} usage records found in the last ${result.days} days.`,
      "Run with `--demo` to preview a realistic 30-day Claude Code savings receipt:",
      "",
      "```bash",
      "npx openrouter-bill-diff --claude-code --demo",
      "```",
    );
    return lines.join("\n");
  }

  const t = result.totals;
  const feePct = (result.reload_fee_rate * 100).toFixed(1);
  lines.push(
    "",
    "| Model | Input (Uncached / Cache Read / Write) | Output | List USD | Jarbird USD | Savings |",
    "| --- | --- | --- | ---: | ---: | ---: |",
  );

  for (const row of result.itemized) {
    const uncached = Math.max(0, row.tokens.prompt - row.tokens.cached_read - row.tokens.cache_write);
    lines.push(
      `| \`${row.model}\` | ${fmtTok(uncached)} / ${fmtTok(row.tokens.cached_read)} / ${fmtTok(row.tokens.cache_write)} | ${fmtTok(row.tokens.completion)} | ${fmtUsd(row.openrouter_list_usd)} | **${fmtUsd(row.jarbird_estimated_usd)}** | **-${row.delta_vs_list_pct.toFixed(1)}%** |`,
    );
  }

  lines.push(
    "",
    "### Summary",
    `- **Anthropic / OpenRouter List (${result.days}d):** ${fmtUsd(t.openrouter_list_usd)}`,
    `- **OpenRouter + ${feePct}% Card Deposit Fee:** ${fmtUsd(t.openrouter_with_reload_fee_usd)}`,
    `- **Jarbird Live Estimate (0% beta markup, 0% Base/Polygon/Arbitrum USDC fee):** **${fmtUsd(t.jarbird_with_zdr_split_usd)}**`,
    `- **Estimated ${result.days}-Day Savings:** **${fmtUsd(t.savings_vs_list_usd)} (${t.savings_vs_list_pct.toFixed(1)}%)** vs. list · **${fmtUsd(t.savings_vs_openrouter_plus_fee_usd)} (${t.savings_vs_openrouter_plus_fee_pct.toFixed(1)}%)** vs. OpenRouter + ${feePct}% fee`,
  );

  if (result.zdr_share > 0) {
    lines.push(
      `- **ZDR Split (${Math.round(result.zdr_share * 100)}%):** ${fmtUsd(t.zdr_list_portion_usd)} on OpenRouter ZDR list + ${fmtUsd(t.discount_relay_portion_usd)} on audited relays`,
    );
  }

  lines.push(
    "",
    "### Switch Claude Code in 2 Lines",
    "```bash",
    ...result.setup,
    "```",
    "",
    "- **Browser CSV Autopsy (zero upload):** https://jarbird.com/bill-diff/?utm_source=cli_npm&utm_medium=markdown&utm_campaign=bill_diff",
    "- **Starter credit ($1 free):** https://jarbird.com/app/signup?utm_source=cli_npm&utm_medium=markdown&utm_campaign=bill_diff",
    "",
    `> ${result.disclosure}`,
  );

  return lines.join("\n");
}

export function formatLocalAuditTerminal(result) {
  const label = result.source === "codex" ? "Codex CLI" : "Claude Code";
  const demoTag = result.is_demo ? " [DEMO]" : "";
  const hr = "─".repeat(72);

  if (result.empty) {
    return [
      hr,
      `  JARBIRD BILL AUDIT — ${label} (Last ${result.days} days)`,
      hr,
      `  No ${label} JSONL usage found in the last ${result.days} days.`,
      "  Try the built-in 30-day heavy developer fixture:",
      "    npx openrouter-bill-diff --claude-code --demo",
      hr,
    ].join("\n");
  }

  const t = result.totals;
  const feePct = (result.reload_fee_rate * 100).toFixed(1);
  const lines = [
    hr,
    `  JARBIRD ${result.days}-DAY ${label.toUpperCase()} SAVINGS RECEIPT${demoTag}`,
    `  Prices: ${result.prices_as_of} | 0% beta markup | 100% local scan`,
    `  Usage:  ${result.scan.sessions_with_usage} sessions · ${result.scan.requests_counted.toLocaleString("en-US")} turns (zero prompts read)`,
    hr,
  ];

  for (const row of result.itemized) {
    const uncached = Math.max(0, row.tokens.prompt - row.tokens.cached_read - row.tokens.cache_write);
    lines.push(
      `  ${row.model.padEnd(28)} List ${fmtUsd(row.openrouter_list_usd).padStart(9)}  ->  Jarbird ${fmtUsd(row.jarbird_estimated_usd).padStart(9)}  (-${row.delta_vs_list_pct.toFixed(1)}%)`,
    );
    lines.push(
      `    tokens: in ${fmtTok(uncached)} | cache_read ${fmtTok(row.tokens.cached_read)} | cache_write ${fmtTok(row.tokens.cache_write)} | out ${fmtTok(row.tokens.completion)}`,
    );
  }

  lines.push(
    hr,
    `  List / Anthropic Total (${result.days}d):        ${fmtUsd(t.openrouter_list_usd).padStart(10)}`,
    `  OpenRouter + ${feePct}% Card Fee:           ${fmtUsd(t.openrouter_with_reload_fee_usd).padStart(10)}`,
    `  Jarbird Live Estimate (0% USDC fee):  ${fmtUsd(t.jarbird_with_zdr_split_usd).padStart(10)}`,
    `  ESTIMATED ${result.days}D SAVINGS:               ${fmtUsd(t.savings_vs_list_usd).padStart(10)}  (-${t.savings_vs_list_pct.toFixed(1)}% vs list)`,
    `  SAVINGS VS OPENROUTER + ${feePct}% FEE:     ${fmtUsd(t.savings_vs_openrouter_plus_fee_usd).padStart(10)}  (-${t.savings_vs_openrouter_plus_fee_pct.toFixed(1)}%)`,
    hr,
    "  Switch Claude Code in 2 lines:",
    `    ${result.setup[0]}`,
    `    ${result.setup[1]}`,
    "",
    "  Privacy: Ordinary audited relays may observe prompts. Set header",
    "  X-Jarbird-ZDR: true (or provider.zdr: true) to pin sensitive calls",
    "  to OpenRouter Zero Data Retention at list price (https://jarbird.com/safety/).",
    "  Browser CSV Autopsy: https://jarbird.com/bill-diff/?utm_source=cli_npm&utm_medium=terminal&utm_campaign=bill_diff",
    "  Claim $1 starter credit: https://jarbird.com/app/signup?utm_source=cli_npm&utm_medium=terminal&utm_campaign=bill_diff",
    "  Shareable Markdown: re-run with --markdown",
    hr,
  );

  return lines.join("\n");
}
