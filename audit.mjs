#!/usr/bin/env node
// Jarbird live OpenRouter overpayment auditor (zero-dependency Node 20+).
// Works both directly (`node audit.mjs`) and piped (`curl -sL ... | node`).
// Usage:
//   curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.mjs | node
//   node audit.mjs --model anthropic/claude-opus-5.5 --in-m 20 --out-m 5
//   node audit.mjs --spend 1200 --model anthropic/claude-opus-5.5
//   node audit.mjs --csv openrouter_activity.csv
//   node audit.mjs --json

const SIGHTINGS_URL = "https://jarbird.com/api/v1/sightings";
const OR_CREDIT_FEE = 0.055;
const MAX_SAVINGS_PCT = 95.0; // exclude extreme transient relay anomalies
const FLAGSHIP_IDS = [
  "openai/gpt-6.3-astra",
  "openai/gpt-6.2-astra",
  "openai/gpt-6.2-sol",
  "anthropic/claude-fable-5.2",
  "anthropic/claude-opus-5.5",
  "anthropic/claude-sonnet-5.5",
];

function parseArgs(argv) {
  const opts = {
    model: null,
    inM: null,
    outM: null,
    spend: null,
    csv: null,
    top: 6,
    plain: false,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "--plain" || a === "--no-color") opts.plain = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--model" && argv[i + 1]) opts.model = argv[++i];
    else if (a === "--in-m" && argv[i + 1]) opts.inM = Number(argv[++i]);
    else if (a === "--out-m" && argv[i + 1]) opts.outM = Number(argv[++i]);
    else if (a === "--spend" && argv[i + 1]) opts.spend = Number(argv[++i]);
    else if (a === "--csv" && argv[i + 1]) opts.csv = argv[++i];
    else if (a === "--top" && argv[i + 1]) opts.top = Math.max(1, Math.min(20, Number(argv[++i]) || 5));
    else if (a.startsWith("--model=")) opts.model = a.slice(8);
    else if (a.startsWith("--in-m=")) opts.inM = Number(a.slice(7));
    else if (a.startsWith("--out-m=")) opts.outM = Number(a.slice(8));
    else if (a.startsWith("--spend=")) opts.spend = Number(a.slice(8));
    else if (a.startsWith("--csv=")) opts.csv = a.slice(6);
    else if (a.startsWith("--top=")) opts.top = Math.max(1, Math.min(20, Number(a.slice(6)) || 5));
  }
  return opts;
}

function printHelp() {
  console.log(`Jarbird OpenRouter Overpayment Auditor (live /api/v1/sightings)

Usage:
  node audit.mjs [options]
  curl -sL https://raw.githubusercontent.com/elevenyellow/openrouter-vs-jarbird-live/main/audit.mjs | node

Options:
  --model <id>    Audit a specific model (e.g. anthropic/claude-opus-5.5 or opus-5.5)
  --in-m <num>    Input tokens in millions (default: 40 when --out-m unset, or derived from --spend)
  --out-m <num>   Output tokens in millions (default: 10 when --in-m unset, or derived from --spend)
  --spend <usd>   Monthly OpenRouter list spend in USD (assumes 4:1 input:output token ratio)
  --csv <path>    Audit an OpenRouter activity CSV export (groups anthropic/* & openai/* rows)
  --top <n>       Show top N cheapest live spreads in summary table (default: 5)
  --plain         Disable ANSI color codes
  --json          Output machine-readable JSON
  -h, --help      Show this help`);
}

function normalizeSightings(payload) {
  const data = payload?.data ?? {};
  const pricesAsOf = String(data.prices_as_of ?? "unknown");
  const markupRate = Number(data.markup_rate ?? 0);
  const counts = { admitted: 0, quarantined: 0, banned: 0 };
  for (const b of data.birds ?? []) {
    const st = String(b?.status ?? "");
    if (st in counts) counts[st]++;
  }

  const models = [];
  for (const m of data.models ?? []) {
    const id = String(m?.id ?? "");
    if (!id || id.includes(":batch")) continue;
    const listIn = Number(m?.list_pricing?.prompt ?? 0) * 1e6;
    const listOut = Number(m?.list_pricing?.completion ?? 0) * 1e6;
    if (!(listIn > 0 && listOut > 0)) continue;

    let bestIn = listIn;
    let bestOut = listOut;
    let hasDiscount = false;
    for (const b of m.birds ?? []) {
      if (b?.status !== "admitted" || !b?.pricing) continue;
      const pIn = Number(b.pricing.prompt ?? 0) * 1e6;
      const pOut = Number(b.pricing.completion ?? 0) * 1e6;
      if (!(pIn > 0 && pOut > 0)) continue;
      // Jarbird charges never exceed OpenRouter list price.
      const effIn = Math.min(pIn, listIn);
      const effOut = Math.min(pOut, listOut);
      if (4 * effIn + effOut < 4 * bestIn + bestOut) {
        bestIn = effIn;
        bestOut = effOut;
        hasDiscount = effIn < listIn || effOut < listOut;
      }
    }

    const blendedList = 4 * listIn + listOut;
    const blendedRoute = 4 * bestIn + bestOut;
    const savingsPct = blendedList > 0 ? (1 - blendedRoute / blendedList) * 100 : 0;
    if (savingsPct > MAX_SAVINGS_PCT) continue; // drop transient >95% outliers

    const multiplier = blendedRoute > 0 ? blendedList / blendedRoute : 1;
    models.push({
      id,
      listIn,
      listOut,
      routeIn: bestIn,
      routeOut: bestOut,
      hasDiscount: hasDiscount && savingsPct >= 1,
      savingsPct,
      multiplier,
    });
  }

  const flagshipRank = new Map(FLAGSHIP_IDS.map((id, i) => [id, i]));
  const discounted = models
    .filter((m) => m.hasDiscount)
    .sort((a, b) => {
      const ra = flagshipRank.has(a.id) ? flagshipRank.get(a.id) : 999;
      const rb = flagshipRank.has(b.id) ? flagshipRank.get(b.id) : 999;
      if (ra !== rb) return ra - rb;
      return b.savingsPct - a.savingsPct || b.listOut - a.listOut;
    });

  return { pricesAsOf, markupRate, counts, totalTracked: (data.models ?? []).length, models, discounted };
}

function findModel(models, query) {
  if (!query) return null;
  const q = query.trim().toLowerCase();
  return (
    models.find((m) => m.id.toLowerCase() === q) ||
    models.find((m) => m.id.toLowerCase().endsWith("/" + q)) ||
    models.find((m) => m.id.toLowerCase().includes(q)) ||
    null
  );
}

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

async function auditCsv(csvPath, models) {
  const { readFileSync } = await import("node:fs");
  const raw = readFileSync(csvPath, "utf8");
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) throw new Error("CSV has no data rows.");
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ""));
  const idxModel = headers.findIndex((h) => ["model", "model_permaslug", "model_id", "modelid"].includes(h));
  const idxIn = headers.findIndex((h) => ["tokens_prompt", "prompt_tokens", "input_tokens", "inputtokens"].includes(h));
  const idxOut = headers.findIndex((h) => ["tokens_completion", "completion_tokens", "output_tokens", "outputtokens"].includes(h));
  const idxCost = headers.findIndex((h) => ["usage", "cost", "cost_usd", "total_cost"].includes(h));

  if (idxModel < 0 || (idxIn < 0 && idxOut < 0 && idxCost < 0)) {
    throw new Error("CSV must include a model column and token (tokens_prompt/tokens_completion) or cost column.");
  }

  const byModel = new Map();
  let matchedRows = 0;
  let skippedRows = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const modelId = cols[idxModel] ?? "";
    const match = findModel(models, modelId);
    if (!match) {
      skippedRows++;
      continue;
    }
    matchedRows++;
    const pTok = idxIn >= 0 ? Number(cols[idxIn] || 0) : 0;
    const cTok = idxOut >= 0 ? Number(cols[idxOut] || 0) : 0;
    const rawCost = idxCost >= 0 ? Number(String(cols[idxCost] || "0").replace(/[^0-9.-]/g, "")) : 0;

    let listCost = 0;
    let routeCost = 0;
    if (pTok > 0 || cTok > 0) {
      listCost = (pTok / 1e6) * match.listIn + (cTok / 1e6) * match.listOut;
      routeCost = (pTok / 1e6) * match.routeIn + (cTok / 1e6) * match.routeOut;
    } else if (rawCost > 0) {
      listCost = rawCost;
      routeCost = rawCost * (1 - match.savingsPct / 100);
    }

    const prev = byModel.get(match.id) ?? { id: match.id, listCost: 0, routeCost: 0, rows: 0, savingsPct: match.savingsPct };
    prev.listCost += listCost;
    prev.routeCost += routeCost;
    prev.rows += 1;
    byModel.set(match.id, prev);
  }

  const items = [...byModel.values()].sort((a, b) => b.listCost - b.listCost);
  const listTotal = items.reduce((s, x) => s + x.listCost, 0);
  const routeTotal = items.reduce((s, x) => s + x.routeCost, 0);
  return { matchedRows, skippedRows, items, listTotal, routeTotal };
}

const fmtUsd = (n) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtRate = (n) => "$" + n.toFixed(2);
const padRow = (left, right, width = 58) => {
  const gap = Math.max(1, width - left.length - right.length);
  return left + " ".repeat(gap) + right;
};

function roastLine(mult, delta) {
  if (mult >= 5) return `VERDICT: PAYING ${mult.toFixed(1)}x OUR ROUTE COST TO READ PUBLIC HTML.`;
  if (mult >= 2.5) return `VERDICT: ${fmtUsd(delta)}/MO HANDED TO RETAIL LIST FOR NON-PII RUNS.`;
  return `VERDICT: ${fmtUsd(delta)}/MO DIFFERENCE AT 0% BETA MARKUP.`;
}

function renderReceipt(sightings, opts, audit) {
  const useColor = !opts.plain && process.stdout.isTTY && !process.env.NO_COLOR;
  const c = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
  const bold = (s) => c("1", s);
  const dim = (s) => c("2", s);
  const lime = (s) => c("92;1", s);
  const red = (s) => c("91;1", s);
  const yellow = (s) => c("93;1", s);
  const cyan = (s) => c("96", s);

  const W = 58;
  const saw = "/\\".repeat(W / 2);
  const eq = "=".repeat(W);
  const dash = "-".repeat(W);
  const out = [];

  out.push(dim(saw));
  out.push(bold("              JARBIRD TOKEN OVERPAYMENT AUTOPSY"));
  out.push(dim(`          LIVE SIGHTINGS · ${sightings.pricesAsOf}`));
  out.push(
    dim(
      `   RELAY REGISTER: ${sightings.counts.admitted} ADMITTED · ${sightings.counts.quarantined} QUARANTINED · ${sightings.counts.banned} BANNED`
    )
  );
  out.push(eq);

  if (audit.kind === "csv") {
    out.push(bold(`CSV AUDIT: ${opts.csv}`));
    out.push(dim(`Matched ${audit.matchedRows} anthropic/*/openai/* rows (${audit.skippedRows} skipped)`));
    out.push(dash);
    for (const item of audit.items.slice(0, 8)) {
      const label = item.id.slice(0, 31).padEnd(31);
      const val = `${fmtUsd(item.listCost)} -> ${fmtUsd(item.routeCost)}`;
      out.push(padRow(label, val, W));
    }
    out.push(dash);
  } else {
    out.push(bold(`MODEL: ${audit.model.id}`));
    out.push(
      dim(
        `VOLUME: ${audit.inM.toFixed(1)}M in / ${audit.outM.toFixed(1)}M out  (${fmtRate(audit.model.routeIn)}/${fmtRate(audit.model.routeOut)} vs ${fmtRate(audit.model.listIn)}/${fmtRate(audit.model.listOut)} /1M)`
      )
    );
    out.push(dash);
  }

  const creditFee = audit.listTotal * OR_CREDIT_FEE;
  const retailWithFee = audit.listTotal + creditFee;
  const savingsVsList = Math.max(0, audit.listTotal - audit.routeTotal);
  const savingsPct = audit.listTotal > 0 ? (savingsVsList / audit.listTotal) * 100 : 0;
  const mult = audit.routeTotal > 0 ? audit.listTotal / audit.routeTotal : 1;

  out.push(padRow("OPENROUTER LIST PRICE", red(fmtUsd(audit.listTotal)), W + (useColor ? 11 : 0)));
  out.push(padRow("OPENROUTER 5.5% CREDIT FEE", dim("+" + fmtUsd(creditFee)), W + (useColor ? 8 : 0)));
  out.push(padRow("RETAIL CASH OUTFLOW", bold(fmtUsd(retailWithFee)), W + (useColor ? 8 : 0)));
  out.push(dash);
  out.push(padRow("JARBIRD ADMITTED ROUTE", lime(fmtUsd(audit.routeTotal)), W + (useColor ? 11 : 0)));
  out.push(padRow(`JARBIRD BETA MARKUP (${sightings.markupRate}%)`, "$0.00", W));
  out.push(dash);
  out.push(
    padRow(
      "SPREAD VS OPENROUTER LIST",
      lime(`-${fmtUsd(savingsVsList)} (-${savingsPct.toFixed(1)}%, ${mult.toFixed(1)}x)`),
      W + (useColor ? 11 : 0)
    )
  );
  out.push(padRow("ANNUALIZED SPREAD (12x)", yellow(fmtUsd(savingsVsList * 12)), W + (useColor ? 11 : 0)));
  out.push(eq);
  out.push(red(roastLine(mult, savingsVsList)));
  out.push(dash);
  out.push(bold(`LATEST FLAGSHIP SPREADS (<=95% GUARD · ${sightings.discounted.length} CHEAPER)`));
  for (const m of sightings.discounted.slice(0, opts.top)) {
    const left = `${m.id.slice(0, 29).padEnd(29)} ${fmtRate(m.routeIn)}/${fmtRate(m.routeOut)}`;
    const right = `vs ${fmtRate(m.listIn)}/${fmtRate(m.listOut)} (-${m.savingsPct.toFixed(1)}%)`;
    out.push(padRow(left, lime(right), W + (useColor ? 11 : 0)));
  }
  out.push(eq);
  out.push(bold("HONEST BOUNDARIES (READ BEFORE SWAPPING base_url):"));
  out.push("* Relays see and may log ordinary prompts -> non-sensitive only");
  out.push('* Secrets? Pass {"provider":{"zdr":true}} -> OpenRouter only (0% beta markup)');
  out.push("* Endpoint: POST /api/v1/chat/completions (anthropic/* & openai/* text)");
  out.push("* Charges never exceed OpenRouter list · $1 USDC Base/Polygon/Arb ($10 Eth)");
  out.push("* Test first: Google sign-in unlocks $5-$20 starter pool while open ($50/day)");
  out.push(dash);
  out.push(cyan("Sign up:      https://jarbird.com/app/signup?utm_source=cli_mjs&utm_medium=terminal&utm_campaign=wave6"));
  out.push(cyan("Live table:   https://jarbird.com/compare/?utm_source=cli_mjs&utm_medium=terminal&utm_campaign=wave6"));
  out.push(cyan("Web receipt:  https://elevenyellow.github.io/openrouter-vs-jarbird-live/"));
  out.push(dim(saw));

  console.log(out.join("\n"));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const res = await fetch(SIGHTINGS_URL, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Failed to fetch ${SIGHTINGS_URL}: HTTP ${res.status}`);
  const sightings = normalizeSightings(await res.json());

  let audit;
  if (opts.csv) {
    const csvRes = await auditCsv(opts.csv, sightings.models);
    audit = { kind: "csv", ...csvRes };
  } else {
    const picked =
      findModel(sightings.models, opts.model) ||
      findModel(sightings.discounted, "anthropic/claude-opus-5.5") ||
      sightings.discounted[0] ||
      sightings.models[0];
    if (!picked) throw new Error("No qualifying models found in live sightings.");

    let inM = opts.inM;
    let outM = opts.outM;
    if (opts.spend && opts.spend > 0) {
      // Derive 4:1 input:output token volume matching monthly OpenRouter list spend.
      const unit4to1 = 4 * picked.listIn + picked.listOut;
      const units = opts.spend / unit4to1;
      inM = units * 4;
      outM = units;
    } else {
      if (!(inM > 0) && !(outM > 0)) {
        inM = 40;
        outM = 10;
      } else {
        inM = inM > 0 ? inM : 0;
        outM = outM > 0 ? outM : 0;
      }
    }

    const listTotal = inM * picked.listIn + outM * picked.listOut;
    const routeTotal = inM * picked.routeIn + outM * picked.routeOut;
    audit = { kind: "single", model: picked, inM, outM, listTotal, routeTotal };
  }

  if (opts.json) {
    const creditFee = audit.listTotal * OR_CREDIT_FEE;
    const savingsVsList = Math.max(0, audit.listTotal - audit.routeTotal);
    console.log(
      JSON.stringify(
        {
          prices_as_of: sightings.pricesAsOf,
          markup_rate: sightings.markupRate,
          relay_register: sightings.counts,
          endpoint: "POST https://jarbird.com/api/v1/chat/completions",
          audit: {
            kind: audit.kind,
            model: audit.model?.id ?? null,
            in_millions: audit.inM ?? null,
            out_millions: audit.outM ?? null,
            openrouter_list_usd: Number(audit.listTotal.toFixed(4)),
            openrouter_credit_fee_5_5_pct_usd: Number(creditFee.toFixed(4)),
            jarbird_route_usd: Number(audit.routeTotal.toFixed(4)),
            savings_vs_list_usd: Number(savingsVsList.toFixed(4)),
            savings_vs_list_pct: Number((audit.listTotal > 0 ? (savingsVsList / audit.listTotal) * 100 : 0).toFixed(2)),
            multiplier_vs_route: Number((audit.routeTotal > 0 ? audit.listTotal / audit.routeTotal : 1).toFixed(2)),
          },
          top_spreads: sightings.discounted.slice(0, opts.top).map((m) => ({
            id: m.id,
            jarbird_in_per_1m: Number(m.routeIn.toFixed(4)),
            jarbird_out_per_1m: Number(m.routeOut.toFixed(4)),
            openrouter_list_in_per_1m: Number(m.listIn.toFixed(4)),
            openrouter_list_out_per_1m: Number(m.listOut.toFixed(4)),
            savings_vs_list_pct: Number(m.savingsPct.toFixed(2)),
          })),
          privacy: 'Relays see and may log ordinary prompts. Pass {"provider":{"zdr":true}} for OpenRouter-only routing (0% beta markup).',
          signup_url: "https://jarbird.com/app/signup?utm_source=cli_mjs&utm_medium=terminal&utm_campaign=wave6",
          starter_pool: "$5-$20 starter balance via Google sign-in while daily $50/day pool is open; ongoing top-ups $1 USDC on Base/Polygon/Arbitrum ($10 Eth USDC/USDT).",
          compare_url: "https://jarbird.com/compare/?utm_source=cli_mjs&utm_medium=terminal&utm_campaign=wave6",
        },
        null,
        2
      )
    );
    return;
  }

  renderReceipt(sightings, opts, audit);
}

main().catch((err) => {
  console.error("jarbird audit error:", err.message);
  process.exit(1);
});
