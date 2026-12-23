#!/usr/bin/env node
/**
 * Generate a New API / One API upstream channel JSON payload from JarBird's
 * public /api/v1/models?limit=1000 catalogue (excluding :batch SKUs).
 */

import fs from "node:fs";

export const DEFAULT_MODELS_URL = "https://jarbird.com/api/v1/models?limit=1000";

export function filterChatModels(rawModels) {
  const list = Array.isArray(rawModels?.data)
    ? rawModels.data
    : Array.isArray(rawModels)
      ? rawModels
      : [];
  const ids = [];
  for (const m of list) {
    const id = String(m?.id || "").trim();
    if (!id || id.endsWith(":batch")) continue;
    const endpoints = m?.endpoints;
    if (Array.isArray(endpoints) && endpoints.length > 0 && !endpoints.includes("/api/v1/chat/completions")) {
      continue;
    }
    ids.push(id);
  }
  return Array.from(new Set(ids)).sort();
}

export function buildChannelPayload(modelIds, { zdr = false, name = null, group = null } = {}) {
  return {
    name: name || (zdr ? "jarbird-zdr-sensitive" : "jarbird-spot-non-pii"),
    type: 1,
    base_url: "https://jarbird.com/api/v1",
    chat_completions_endpoint: "https://jarbird.com/api/v1/chat/completions",
    key: "REPLACE_WITH_JARBIRD_API_KEY",
    group: group || (zdr ? "zdr" : "non-pii"),
    models: modelIds.join(","),
    model_count: modelIds.length,
    priority: 10,
    weight: 1,
    param_override: zdr ? JSON.stringify({ provider: { zdr: true } }) : null,
    privacy_lane: zdr ? "zdr_list" : "discount_relay",
  };
}

async function main(argv = process.argv.slice(2)) {
  const zdr = argv.includes("--zdr");
  const fileIdx = argv.indexOf("--models-file");
  let modelIds;
  if (fileIdx !== -1 && argv[fileIdx + 1]) {
    const parsed = JSON.parse(fs.readFileSync(argv[fileIdx + 1], "utf8"));
    if (Array.isArray(parsed?.channels)) {
      modelIds = parsed.channels[0].models.split(",").map((s) => s.trim()).filter(Boolean);
    } else {
      modelIds = filterChatModels(parsed);
    }
  } else {
    const resp = await fetch(DEFAULT_MODELS_URL, {
      headers: { Accept: "application/json", "User-Agent": "jarbird-new-api-cookbook/0.1.0" },
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} fetching ${DEFAULT_MODELS_URL}`);
    }
    modelIds = filterChatModels(await resp.json());
  }

  console.log(JSON.stringify(buildChannelPayload(modelIds, { zdr }), null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  });
}
