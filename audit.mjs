#!/usr/bin/env node
// Estimate standard text token costs from public rates. Node 20+, no packages.
// Examples
//   node audit.mjs --model anthropic/claude-opus-5.5 --in-m 20 --out-m 5
//   node audit.mjs --spend 1200 --model anthropic/claude-opus-5.5
//   node audit.mjs --csv openrouter_activity.csv
//   node audit.mjs --json

const SIGHTINGS_URL = "https://jarbird.com/api/v1/sightings";
const MAX_SAVINGS_PCT = 95;
const ASSUMPTIONS = [
  "One published route per model, with markup included.",
  "Excludes funding fees, cache, tools and tiered pricing.",
  "Spend and cost-only rows assume 4:1 input/output.",
  "Actual routes, retries and charges vary.",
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
  console.log(`Jarbird OpenRouter list comparison (/api/v1/sightings)

Usage:
  node audit.mjs [options]


Options:
  --model <id>    Audit a specific model (e.g. anthropic/claude-opus-5.5 or opus-5.5)
  --in-m <num>    Input tokens in millions (default: 40 when --out-m unset, or derived from --spend)
  --out-m <num>   Output tokens in millions (default: 10 when --in-m unset, or derived from --spend)
  --spend <usd>   Monthly OpenRouter list spend in USD (assumes 4:1 input:output token ratio)
  --csv <path>    Audit an OpenRouter activity CSV export (groups anthropic/* & openai/* rows)
  --top <n>       Show largest 4:1 list gaps from 1% to 95% (default: 6)
  --plain         Disable ANSI color codes
  --json          Output machine-readable JSON
  -h, --help      Show this help`);
}

// Sightings prices include markup. Compare complete rate pairs at this mix,
// with the list scenario first so it wins an exact tie.
function quote(model, inM, outM) {
  const total = ([input, output]) => inM * input + outM * output;
  const best = model.offers.reduce((a, b) => total(b) < total(a) ? b : a);
  const base = total(model.offers[0]);
  const gap = base > 0 ? 100 * (base - total(best)) / base : 0;
  return { routeIn: best[0], routeOut: best[1], savingsPct: gap };
}

function normalizeSightings(payload) {
  const data = payload?.data ?? payload;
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
    if (![listIn, listOut].every(n => Number.isFinite(n) && n > 0)) continue;
    const offers = [[listIn, listOut]];
    for (const b of m.birds ?? []) {
      if (b?.status !== "admitted" || !b?.pricing) continue;
      const input = Number(b.pricing.prompt) * 1e6;
      const output = Number(b.pricing.completion) * 1e6;
      if (input > 0 && output > 0 && input <= listIn && output <= listOut) {
        offers.push([input, output]);
      }
    }
    const {routeIn, routeOut, savingsPct} = quote({offers}, 4, 1);
    if (savingsPct > MAX_SAVINGS_PCT) continue;
    const blendedList = 4 * listIn + listOut;
    const blendedRoute = 4 * routeIn + routeOut;
    const multiplier = blendedRoute > 0 ? blendedList / blendedRoute : 1;
    models.push({
      id,
      listIn,
      listOut,
      offers,
      routeIn,
      routeOut,
      hasDiscount: savingsPct >= 1,
      savingsPct,
      multiplier,
    });
  }

  const discounted = models
    .filter((m) => m.hasDiscount)
    .sort((a, b) => b.savingsPct - a.savingsPct || a.id.localeCompare(b.id));

  return { pricesAsOf, markupRate, counts, totalTracked: (data.models ?? []).length, models, discounted };
}

function findModel(models, query) {
  if (!query) return null;
  const q = query.trim().toLowerCase();
  return (
    models.find((m) => m.id.toLowerCase() === q) ||
    models.find((m) => m.id.toLowerCase().endsWith("/" + q)) ||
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
    const input = cols[idxIn] || "";
    const output = cols[idxOut] || "";
    let inM = Number(input) / 1e6;
    let outM = Number(output) / 1e6;
    if (!input && !output) {
      const cost = Number((cols[idxCost] || "").replace(/^\$/, ""));
      if (!Number.isFinite(cost) || cost <= 0) {
        throw new Error("A matched CSV row needs counts or a positive list amount.");
      }
      outM = cost / (4 * match.listIn + match.listOut);
      inM = 4 * outM;
    } else if (!input || !output || ![inM, outM].every(n => Number.isFinite(n) && n >= 0) || !(inM || outM)) {
      throw new Error("Supply both token counts for every matched row.");
    }
    const prev = byModel.get(match.id) ?? {model: match, inM: 0, outM: 0};
    prev.inM += inM;
    prev.outM += outM;
    byModel.set(match.id, prev);
  }

  if (!matchedRows) throw new Error("No supported rows to estimate.");
  const items = [...byModel.values()].map(({model, inM, outM}) => {
    const {routeIn, routeOut} = quote(model, inM, outM);
    const listCost = inM * model.listIn + outM * model.listOut;
    const routeCost = inM * routeIn + outM * routeOut;
    return {id: model.id, listCost, routeCost};
  }).sort((a, b) => b.listCost - a.listCost);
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
  out.push(bold("              JARBIRD TOKEN COST ESTIMATE"));
  out.push(dim(`          RATES AS OF · ${sightings.pricesAsOf}`));
  out.push(
    dim(
      `   RELAY REGISTER: ${sightings.counts.admitted} ADMITTED · ${sightings.counts.quarantined} QUARANTINED · ${sightings.counts.banned} BANNED`
    )
  );
  out.push(eq);

  if (audit.kind === "csv") {
    out.push(bold(`CSV ESTIMATE`));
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

  const difference = audit.listTotal - audit.routeTotal;
  out.push(padRow("OPENROUTER LIST", fmtUsd(audit.listTotal), W));
  out.push(padRow("JARBIRD ESTIMATE", fmtUsd(audit.routeTotal), W));
  out.push(padRow("ESTIMATED DIFFERENCE FROM LIST", fmtUsd(difference), W));
  out.push(...ASSUMPTIONS);
  out.push(eq);
  out.push(bold("LARGEST 4:1 LIST GAPS (1% TO 95%)"));
  for (const m of sightings.discounted.slice(0, opts.top)) {
    const left = `${m.id.slice(0, 29).padEnd(29)} ${fmtRate(m.routeIn)}/${fmtRate(m.routeOut)}`;
    const right = `vs ${fmtRate(m.listIn)}/${fmtRate(m.listOut)} (-${m.savingsPct.toFixed(1)}%)`;
    out.push(padRow(left, lime(right), W + (useColor ? 11 : 0)));
  }
  out.push(eq);
  out.push("Ordinary relays may log prompts. Use public data only.");
  out.push("Check the dashboard for starter credit eligibility.");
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
    const picked = opts.model !== null
      ? findModel(sightings.models, opts.model)
      : findModel(sightings.models, "anthropic/claude-opus-5.5") ?? sightings.models[0];
    if (!picked) throw new Error("Requested model unavailable. No estimate.");
    if ([opts.inM, opts.outM, opts.spend].some(n => n !== null && (!Number.isFinite(n) || n < 0)) ||
        opts.spend === 0 || (opts.inM === 0 && opts.outM === 0 && opts.spend === null)) {
      throw new Error("Enter a positive spend or token volume.");
    }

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
    const selected = { ...picked, ...quote(picked, inM, outM) };
    const routeTotal = inM * selected.routeIn + outM * selected.routeOut;
    audit = { kind: "single", model: selected, inM, outM, listTotal, routeTotal };
  }

  if (opts.json) {
    const savingsVsList = Math.max(0, audit.listTotal - audit.routeTotal);
    console.log(
      JSON.stringify(
        {
          prices_as_of: sightings.pricesAsOf,
          funding_fees_included: false,
          assumptions: ASSUMPTIONS.join(" "),
          top_spreads_mix: "4:1 input/output",
          markup_rate: sightings.markupRate,
          relay_register: sightings.counts,
          endpoint: "POST https://jarbird.com/api/v1/chat/completions",
          audit: {
            kind: audit.kind,
            model: audit.model?.id ?? null,
            in_millions: audit.inM ?? null,
            out_millions: audit.outM ?? null,
            openrouter_list_usd: Number(audit.listTotal.toFixed(4)),
            openrouter_credit_fee_5_5_pct_usd: 0,
            matched_rows: audit.matchedRows ?? null,
            skipped_rows: audit.skippedRows ?? null,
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
          privacy: "Ordinary relays may log prompts. Use public data only.",
          signup_url: "https://jarbird.com/app/signup?utm_source=cli_mjs&utm_medium=terminal&utm_campaign=wave6",
          starter_pool: "Check the dashboard for starter credit eligibility.",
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
