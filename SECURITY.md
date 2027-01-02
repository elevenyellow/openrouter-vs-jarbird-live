# Security Policy

## Scope

This repository (`elevenyellow/openrouter-vs-jarbird-live`) contains read-only pricing audit scripts, the zero-dependency `openrouter-bill-diff` CLI and stdio MCP server (`packages/openrouter-bill-diff`), static spread pages, and the `jarbird-cost-guard` Agent Skill (`skills/jarbird-cost-guard/SKILL.md`).

- All bill-diff calculations run locally in your shell or browser. No API keys, session prompts, or CSV exports are uploaded to Jarbird servers by these tools.
- Keyless network reads query public pricing endpoints (`https://jarbird.com/api/v1/sightings`, `https://jarbird.com/api/v1/models`, and `https://openrouter.ai/api/v1/models`).
- Routing privacy and Zero Data Retention (`X-Jarbird-ZDR: true` / `provider.zdr: true`) behavior for the hosted Jarbird gateway is documented at https://jarbird.com/safety/ and https://jarbird.com/terms/ .

## Reporting a Vulnerability

If you find a security issue in this repository or in Jarbird routing infrastructure:

1. Do not open a public issue with exploit details or exposed credentials.
2. Email `security@jarbird.com` with reproduction steps and affected file paths or endpoints.
3. We acknowledge reports within 48 hours and publish fixes in this repository once verified.
