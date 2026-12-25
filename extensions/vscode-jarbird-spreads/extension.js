"use strict";

const vscode = require("vscode");
const {
  JARBIRD_BASE_URL,
  JARBIRD_PRICING_URL,
  JARBIRD_SAFETY_URL,
  buildQuickPickItems,
  fetchLiveSightings,
  formatStatusBarLabel,
} = require("./sightings");

const REFRESH_INTERVAL_MS = 15 * 60 * 1000;

let cachedSightings = null;
let refreshTimer = null;

async function refresh(statusBarItem, { notify = false } = {}) {
  try {
    cachedSightings = await fetchLiveSightings();
    const { text, tooltip } = formatStatusBarLabel(cachedSightings);
    statusBarItem.text = text;
    statusBarItem.tooltip = tooltip;
    if (notify) {
      vscode.window.showInformationMessage(
        `Jarbird spreads updated (${cachedSightings.rows.length} models as of ${cachedSightings.pricesAsOf}).`
      );
    }
  } catch (err) {
    statusBarItem.text = "$(warning) Jarbird: Offline";
    statusBarItem.tooltip = `Could not reach https://jarbird.com/api/v1/sightings (${err?.message || String(err)}). Click to retry.`;
    if (notify) {
      vscode.window.showWarningMessage(`Jarbird sightings fetch failed: ${err?.message || String(err)}`);
    }
  }
}

function activate(context) {
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = "jarbird.showLiveSpreads";
  statusBarItem.text = "$(sync~spin) Jarbird: Loading…";
  statusBarItem.tooltip = "Fetching live OpenRouter vs. Jarbird sightings (zero API keys)";
  statusBarItem.show();

  const showLiveSpreads = vscode.commands.registerCommand("jarbird.showLiveSpreads", async () => {
    if (!cachedSightings) {
      await refresh(statusBarItem);
    }
    if (!cachedSightings) {
      return;
    }

    const items = buildQuickPickItems(cachedSightings);
    const picked = await vscode.window.showQuickPick(items, {
      title: `OpenRouter vs. Jarbird Live Spreads (${cachedSightings.pricesAsOf || "live"})`,
      placeHolder: "Search models (e.g. opus-5.6, sonnet-5.6, gpt-6.3) — select for quick actions",
      matchOnDescription: true,
      matchOnDetail: true,
    });
    if (!picked) {
      return;
    }

    const action = await vscode.window.showQuickPick(
      [
        { label: "$(copy) Copy Model ID", id: "model", description: picked.row.id },
        { label: "$(link) Copy OpenAI-Compatible Base URL", id: "base", description: JARBIRD_BASE_URL },
        { label: "$(book) Open Model Docs", id: "docs", description: `https://jarbird.com/docs/models/${picked.row.id}/` },
        { label: "$(graph) Open Live Pricing & Evidence", id: "pricing", description: JARBIRD_PRICING_URL },
        { label: "$(shield) Open Safety & ZDR Docs (provider.zdr: true)", id: "safety", description: JARBIRD_SAFETY_URL },
      ],
      { title: picked.row.id, placeHolder: "Choose an action" }
    );
    if (!action) {
      return;
    }

    if (action.id === "model") {
      await vscode.env.clipboard.writeText(picked.row.id);
      vscode.window.showInformationMessage(`Copied model ID: ${picked.row.id}`);
    } else if (action.id === "base") {
      await vscode.env.clipboard.writeText(JARBIRD_BASE_URL);
      vscode.window.showInformationMessage(`Copied Jarbird base URL: ${JARBIRD_BASE_URL}`);
    } else if (action.id === "docs") {
      await vscode.env.openExternal(vscode.Uri.parse(`https://jarbird.com/docs/models/${picked.row.id}/`));
    } else if (action.id === "pricing") {
      await vscode.env.openExternal(vscode.Uri.parse(JARBIRD_PRICING_URL));
    } else if (action.id === "safety") {
      await vscode.env.openExternal(vscode.Uri.parse(JARBIRD_SAFETY_URL));
    }
  });

  const copyBaseUrl = vscode.commands.registerCommand("jarbird.copyBaseUrl", async () => {
    await vscode.env.clipboard.writeText(JARBIRD_BASE_URL);
    vscode.window.showInformationMessage(`Copied Jarbird OpenAI-compatible Base URL: ${JARBIRD_BASE_URL}`);
  });

  const openPricing = vscode.commands.registerCommand("jarbird.openPricing", async () => {
    await vscode.env.openExternal(vscode.Uri.parse(JARBIRD_PRICING_URL));
  });

  const refreshCmd = vscode.commands.registerCommand("jarbird.refreshSpreads", async () => {
    await refresh(statusBarItem, { notify: true });
  });

  context.subscriptions.push(statusBarItem, showLiveSpreads, copyBaseUrl, openPricing, refreshCmd);

  refresh(statusBarItem);
  refreshTimer = setInterval(() => {
    refresh(statusBarItem);
  }, REFRESH_INTERVAL_MS);
}

function deactivate() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

module.exports = { activate, deactivate };
