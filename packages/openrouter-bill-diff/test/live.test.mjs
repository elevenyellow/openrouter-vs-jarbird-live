import test from "node:test";
import assert from "node:assert/strict";
import { FeedClient } from "../src/api.mjs";
import {
  checkRelayAuditStatus,
  compareModelPrices,
  diffOpenRouterBill,
} from "../src/pricing.mjs";

const SKIP_LIVE = process.env.RUN_LIVE_TESTS !== "1";

test(
  "live smoke test against https://jarbird.com/api/v1/sightings and /api/v1/models?limit=1000",
  { skip: SKIP_LIVE },
  async () => {
    const client = new FeedClient();
    const { sightings, models } = await client.getFeeds({ forceRefresh: true });

    assert.ok(typeof sightings.prices_as_of === "string" && sightings.prices_as_of.length > 0);
    assert.ok(Array.isArray(sightings.birds) && sightings.birds.length > 0);
    assert.ok(Array.isArray(sightings.models) && sightings.models.length > 0);
    assert.ok(Array.isArray(models) && models.length > 0);

    const comparison = compareModelPrices(sightings, models);
    assert.ok(comparison.summary.total_matched > 0);
    assert.ok(comparison.disclosure.includes("zdr"));

    // Pick first synchronous non-batch model from live feed for diff + audit checks
    const firstChatModel = comparison.models[0];
    assert.ok(firstChatModel?.id);

    const diff = diffOpenRouterBill(sightings, models, {
      csv_or_items: [
        {
          model: firstChatModel.id,
          prompt_tokens: 10000,
          cached_tokens: 4000,
          completion_tokens: 500,
        },
      ],
      zdr_share: 0.25,
    });
    assert.equal(diff.priced_rows, 1);
    assert.ok(diff.totals.openrouter_list_usd >= diff.totals.jarbird_with_zdr_split_usd);
    assert.ok(diff.totals.openrouter_with_reload_fee_usd > diff.totals.openrouter_list_usd);

    const audit = checkRelayAuditStatus(sightings, { model: firstChatModel.id });
    assert.ok(audit.birds.length > 0);
    assert.equal(audit.models.length, 1);
  }
);
