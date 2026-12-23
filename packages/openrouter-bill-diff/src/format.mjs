/**
 * Human-readable Markdown formatters for CLI and MCP text outputs.
 */

function usd(val, digits = 4) {
  if (val === null || val === undefined) return "N/A";
  return `$${Number(val).toFixed(digits)}`;
}

function per1m(val) {
  if (val === null || val === undefined) return "N/A";
  if (val === 0) return "$0.00";
  if (val < 0.1) return `$${val.toFixed(4)}`;
  if (val < 1) return `$${val.toFixed(3)}`;
  return `$${val.toFixed(2)}`;
}

export function formatCompareMarkdown(result) {
  const lines = [];
  lines.push(`# JarBird vs OpenRouter Live Prices`);
  lines.push(`- **Prices as of:** \`${result.prices_as_of}\` | **JarBird markup:** \`${result.markup_rate}\` | **OpenRouter reload fee modeled:** \`${(result.reload_fee_rate * 100).toFixed(1)}%\``);
  lines.push(
    `- **Summary:** ${result.summary.below_list_count} below-list route(s), ${result.summary.at_list_or_no_discount_count} list-price-only model(s) (of ${result.summary.total_matched} matched).`
  );
  lines.push("");

  if (result.models.length === 0) {
    lines.push(`No models matched query \`${result.query}\`.`);
  } else {
    lines.push(`| Model | OR List (in/out per 1M) | OR +5.5% Fee (in/out) | JarBird Spot (in/out) | Best Route | Gap vs List | Gap vs OR+5.5% |`);
    lines.push(`|---|---:|---:|---:|---|---:|---:|`);
    for (const m of result.models) {
      const listCol = `${per1m(m.openrouter_list_per_1m.prompt)} / ${per1m(m.openrouter_list_per_1m.completion)}`;
      const feeCol = `${per1m(m.openrouter_with_reload_fee_per_1m.prompt)} / ${per1m(m.openrouter_with_reload_fee_per_1m.completion)}`;
      const spotCol = `${per1m(m.jarbird_spot_per_1m.prompt)} / ${per1m(m.jarbird_spot_per_1m.completion)}`;
      const routeCol = m.has_below_list_route ? `\`${m.best_route}\`` : `list-only`;
      lines.push(
        `| \`${m.id}\` | ${listCol} | ${feeCol} | ${spotCol} | ${routeCol} | ${m.blended_gap_vs_list_pct > 0 ? `-${m.blended_gap_vs_list_pct}%` : "0%"} | -${m.blended_gap_vs_openrouter_plus_fee_pct}% |`
      );
    }
  }

  if (result.list_only_model_ids.length > 0 && !result.query) {
    const sample = result.list_only_model_ids.slice(0, 8).map((id) => `\`${id}\``).join(", ");
    const more = result.list_only_model_ids.length > 8 ? ` (+${result.list_only_model_ids.length - 8} more)` : "";
    lines.push("");
    lines.push(`**Models with no below-list relay route right now (billed at list):** ${sample}${more}`);
  }

  lines.push("");
  lines.push(`> ${result.disclosure}`);
  return lines.join("\n");
}

export function formatBillDiffMarkdown(result) {
  const lines = [];
  const t = result.totals;
  lines.push(`# OpenRouter vs JarBird Bill-Diff Receipt`);
  lines.push(`- **Prices as of:** \`${result.prices_as_of}\` | **Priced rows:** ${result.priced_rows} | **ZDR share:** ${(result.zdr_share * 100).toFixed(1)}%`);
  lines.push(`- **OpenRouter list baseline:** ${usd(t.openrouter_list_usd, 6)}`);
  lines.push(`- **OpenRouter effective (+${(result.reload_fee_rate * 100).toFixed(1)}% reload fee):** ${usd(t.openrouter_with_reload_fee_usd, 6)}`);
  lines.push(
    `- **JarBird estimated billed (with ZDR split):** ${usd(t.jarbird_with_zdr_split_usd, 6)} ` +
      `(ZDR list portion: ${usd(t.zdr_list_portion_usd, 6)} · Discount relay portion: ${usd(t.discount_relay_portion_usd, 6)})`
  );
  lines.push(
    `- **Estimated delta vs OpenRouter list:** ${usd(t.savings_vs_list_usd, 6)} (${t.savings_vs_list_pct}%)`
  );
  lines.push(
    `- **Estimated delta vs OpenRouter + ${(result.reload_fee_rate * 100).toFixed(1)}% fee:** ${usd(t.savings_vs_openrouter_plus_fee_usd, 6)} (${t.savings_vs_openrouter_plus_fee_pct}%)`
  );
  if (t.recorded_csv_usd !== null) {
    lines.push(`- **Recorded CSV total:** ${usd(t.recorded_csv_usd, 6)}`);
  }
  lines.push("");

  if (result.itemized.length > 0) {
    lines.push(`| Model | Rows | Prompt (Cached / Write) | Output | Routes | OR List | JarBird Est. | Delta vs List |`);
    lines.push(`|---|---:|---:|---:|---|---:|---:|---:|`);
    for (const row of result.itemized) {
      lines.push(
        `| \`${row.model}\` | ${row.rows} | ${row.tokens.prompt.toLocaleString()} (${row.tokens.cached_read.toLocaleString()} / ${row.tokens.cache_write.toLocaleString()}) | ${row.tokens.completion.toLocaleString()} | ${row.routes.join(", ")} | ${usd(row.openrouter_list_usd, 6)} | ${usd(row.jarbird_estimated_usd, 6)} | ${usd(row.delta_vs_list_usd, 6)} (${row.delta_vs_list_pct}%) |`
      );
    }
  }

  if (result.unpriced_rows.length > 0) {
    lines.push("");
    lines.push(`**Unpriced rows (${result.unpriced_rows.length}):**`);
    for (const u of result.unpriced_rows) {
      lines.push(`- Row ${u.row} (\`${u.model}\`): ${u.reason}`);
    }
  }

  lines.push("");
  for (const c of result.caveats) {
    lines.push(`> ${c}`);
  }
  return lines.join("\n");
}

export function formatAuditMarkdown(result) {
  const lines = [];
  const c = result.bird_status_counts;
  lines.push(`# JarBird Relay Audit Status`);
  lines.push(
    `- **Prices as of:** \`${result.prices_as_of}\` | **Admitted:** ${c.admitted || 0} · **Quarantined:** ${c.quarantined || 0} · **Banned:** ${c.banned || 0}`
  );
  lines.push("");

  if (result.models && result.models.length > 0) {
    for (const m of result.models) {
      lines.push(`## \`${m.model}\` (${m.admitted_route_count} admitted, ${m.below_list_admitted_count} below-list)`);
      if (m.routes.length === 0) {
        lines.push(`No relay routes listed for this model.`);
      } else {
        lines.push(`| Relay | Status | Last Audit (UTC) | Live Quote (in/out per 1M) | Below List? |`);
        lines.push(`|---|---|---|---|---|`);
        for (const r of m.routes) {
          const quote = r.pricing_per_1m
            ? `${per1m(r.pricing_per_1m.prompt)} / ${per1m(r.pricing_per_1m.completion)}`
            : "—";
          lines.push(
            `| \`${r.bird}\` | ${r.status} | \`${r.last_audit_at || "unknown"}\` | ${quote} | ${r.is_below_list ? "yes" : "no"} |`
          );
        }
      }
      lines.push("");
    }
  } else {
    if (result.query) {
      lines.push(`No models matched \`${result.query}\`. Showing global relay audit register:`);
      lines.push("");
    }
    lines.push(`| Relay | Status | Last Audit (UTC) |`);
    lines.push(`|---|---|---|`);
    for (const b of result.birds) {
      lines.push(`| \`${b.name}\` | ${b.status} | \`${b.last_audit_at || "unknown"}\` |`);
    }
  }

  lines.push("");
  lines.push(`> ${result.disclosure}`);
  return lines.join("\n");
}
