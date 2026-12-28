import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ARTICLES = [
  "claude-5-6-prompt-caching-openrouter-spread.md",
  "ai-coding-agents-api-cost-optimization.md",
];

test("Zenn articles have valid frontmatter and PR #1479 accurate facts", () => {
  for (const name of ARTICLES) {
    const text = fs.readFileSync(path.join(DIR, name), "utf8");
    const match = text.match(/^---\n([\s\S]*?)\n---\n/);
    assert.ok(match, `Missing frontmatter in ${name}`);
    const fm = match[1];

    const titleMatch = fm.match(/^title:\s*"([^"]+)"/m);
    assert.ok(titleMatch, `Missing title in ${name}`);
    assert.ok(titleMatch[1].length <= 70, `Zenn title exceeds 70 chars in ${name}: ${titleMatch[1].length}`);

    assert.match(fm, /^emoji:\s*"[^"]+"/m, `Missing emoji in ${name}`);
    assert.match(fm, /^type:\s*"tech"/m, `Expected type: "tech" in ${name}`);
    assert.match(fm, /^published:\s*true/m, `Expected published: true in ${name}`);

    const topicsMatch = fm.match(/^topics:\s*\[([^\]]+)\]/m);
    assert.ok(topicsMatch, `Missing topics in ${name}`);
    const topics = topicsMatch[1]
      .split(",")
      .map((s) => s.trim().replace(/^"|"$/g, ""))
      .filter(Boolean);
    assert.ok(topics.length >= 1 && topics.length <= 5, `Topics count must be 1..5 in ${name}`);
    for (const t of topics) {
      assert.match(t, /^[a-z0-9]+$/, `Invalid Zenn topic "${t}" in ${name}`);
    }

    assert.doesNotMatch(text, /JarBird/, `Casing leak JarBird in ${name}`);
    assert.doesNotMatch(text, /Polar/i, `Unshipped Polar billing mention in ${name}`);
    assert.match(text, /provider.*zdr.*true/, `Missing ZDR disclosure in ${name}`);
    assert.match(text, /\/api\/v1\/chat\/completions/, `Missing endpoint scope in ${name}`);
  }
});
