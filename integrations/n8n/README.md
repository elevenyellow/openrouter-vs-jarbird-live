# n8n Community Workflow: Cost-Capped Claude Sonnet Ticket Triage (with ZDR Split)

Importable n8n workflow template ([`cost-capped-claude-router.json`](./cost-capped-claude-router.json)) implementing a production B2B support-ticket & lead-triage pipeline on **Claude Sonnet** via **JarBird** (`https://jarbird.com/api/v1`) with an automatic **Zero Data Retention (ZDR) split** and per-ticket cost-receipt alerting.

## Architecture

1. **`Ticket Webhook`** — Receives `POST /webhook/jarbird-ticket-triage` JSON payloads (`ticket_id`, `subject`, `body`, optional `contains_pii`).
2. **`Classify PII & Routing Lane`** — Inspects `contains_pii` plus conservative regex detectors (emails, SSNs, payment cards, API tokens like `sk-` / `ghp_` / `AKIA`) to set `requires_zdr`.
3. **`Sensitive or PII?` (ZDR Split):**
   - **True (Sensitive / PII):** Calls `POST https://jarbird.com/api/v1/chat/completions` with `provider: { "zdr": true }` so prompts stay off ordinary discount relays (billed at OpenRouter list price).
   - **False (Non-PII / Public):** Calls `POST https://jarbird.com/api/v1/chat/completions` for standard spot routing (capped at list price when no below-list admitted relay qualifies).
4. **`Extract Triage & Cost Receipt`** — Reads API-reported `usage.cost` and `usage.cost_details.baseline_cost` and flags `cost_cap_exceeded` if `usage.cost > TICKET_COST_CAP_USD`. (Note: this is a post-response alert threshold; pair it with `max_tokens` and JarBird account credit limits for hard spend caps.)
5. **`Cost Cap Exceeded?`** — Routes normal completions to `Respond Normal` and over-threshold calls through `Format Cost Alert` (where you can attach Slack/PagerDuty/Email nodes).

## Quick Start

1. In n8n, choose **Workflows → Import from File** and select [`cost-capped-claude-router.json`](./cost-capped-claude-router.json).
2. Configure environment variables in your n8n instance:
   - `JARBIRD_API_KEY` — Create a key at [jarbird.com/app/signup](https://jarbird.com/app/signup).
   - `TICKET_COST_CAP_USD` — Optional post-response alert threshold (default `0.01`).
3. Activate the workflow and test both lanes with synthetic payloads:

```bash
# Non-PII ticket -> discount_relay lane
curl -X POST http://localhost:5678/webhook/jarbird-ticket-triage \
  -H "Content-Type: application/json" \
  -d '{"ticket_id":"T-101","subject":"Dark mode request","body":"Can you add a dark theme to the billing page?"}'

# Ticket with email / PII -> automatic zdr_list lane (provider.zdr: true)
curl -X POST http://localhost:5678/webhook/jarbird-ticket-triage \
  -H "Content-Type: application/json" \
  -d '{"ticket_id":"T-102","subject":"Invoice question","body":"Please resend receipt to billing@example.com"}'
```

## Privacy & Relay Limits

Regex PII detection is a defense-in-depth guardrail, not a guarantee. For strict compliance workloads, either pass `contains_pii: true` unconditionally or point the workflow solely at the ZDR HTTP node (`provider: {"zdr": true}`). Review [jarbird.com/safety](https://jarbird.com/safety/).

## Validate Template Locally

```bash
python3 -m unittest discover -s integrations/n8n -p 'test_*.py'
```
