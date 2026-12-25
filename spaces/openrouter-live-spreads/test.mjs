import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

test("HuggingFace Static Space README has valid YAML frontmatter and honest PR #1474 disclosures", () => {
  const readme = fs.readFileSync(path.join(__dirname, "README.md"), "utf8");
  assert.match(readme, /^---\n[\s\S]*?\nsdk:\s*static\n(?:[\s\S]*?\n)?app_file:\s*index\.html\n[\s\S]*?\n---/);
  assert.match(readme, /provider\.zdr:\s*true/);
  assert.match(readme, /before streaming starts/i);
  assert.doesNotMatch(readme, /starter credit/i);
  assert.doesNotMatch(readme, /JarBird/);
});

test("spaces/openrouter-live-spreads/index.html and site/live-spreads.html stay identical, safe, and in sitemap", () => {
  const spaceHtml = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const siteHtml = fs.readFileSync(path.join(repoRoot, "site/live-spreads.html"), "utf8");
  assert.equal(spaceHtml, siteHtml);

  // Zero unsafe DOM sinks, zero starter-credit claims, zero external script CDNs
  assert.doesNotMatch(spaceHtml, /\.innerHTML\s*=/);
  assert.doesNotMatch(spaceHtml, /<script[^>]+src=/i);
  assert.doesNotMatch(spaceHtml, /JarBird/);
  assert.match(spaceHtml, /https:\/\/jarbird\.com\/api\/v1\/sightings/);
  assert.match(spaceHtml, /https:\/\/jarbird\.com\/api\/v1\/models\?limit=1000/);

  // Embedded fallback snapshot parses cleanly and includes Opus 5.6 + Sonnet 5.6 + :batch counterparts
  const snapMatch = spaceHtml.match(
    /<script id="embedded-sightings" type="application\/json">([\s\S]*?)<\/script>/
  );
  assert.ok(snapMatch, "missing embedded-sightings JSON script");
  const snap = JSON.parse(snapMatch[1]);
  assert.ok(Array.isArray(snap.data.models) && snap.data.models.length >= 60);

  const byId = new Map(snap.data.models.map((m) => [m.id, m]));
  for (const id of [
    "anthropic/claude-opus-5.6",
    "anthropic/claude-opus-5.6:batch",
    "anthropic/claude-sonnet-5.6",
    "anthropic/claude-sonnet-5.6:batch",
  ]) {
    assert.ok(byId.has(id), `expected ${id} in embedded snapshot`);
  }

  // Verify sitemap lists live-spreads.html
  const sitemap = fs.readFileSync(path.join(repoRoot, "site/sitemap.xml"), "utf8");
  assert.match(sitemap, /https:\/\/elevenyellow\.github\.io\/openrouter-vs-jarbird-live\/live-spreads\.html/);
});

test("packages/openrouter-bill-diff/server.json matches Official MCP Registry schema and package.json mcpName", () => {
  const serverJson = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "packages/openrouter-bill-diff/server.json"), "utf8")
  );
  const pkgJson = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "packages/openrouter-bill-diff/package.json"), "utf8")
  );
  assert.equal(serverJson.$schema, "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json");
  assert.equal(serverJson.name, pkgJson.mcpName);
  assert.equal(serverJson.version, pkgJson.version);
  assert.equal(serverJson.repository.subfolder, "packages/openrouter-bill-diff");
  assert.equal(serverJson.packages[0].registryType, "npm");
  assert.equal(serverJson.packages[0].identifier, pkgJson.name);
  assert.equal(serverJson.packages[0].transport.type, "stdio");
  assert.ok(pkgJson.files.includes("server.json"));
});
