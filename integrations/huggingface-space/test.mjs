import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));

test("Hugging Face Space README has valid sdk: static frontmatter and honest disclosures", () => {
  const readme = fs.readFileSync(path.join(DIR, "README.md"), "utf8");
  assert.match(readme, /^---\n[\s\S]*sdk:\s*static[\s\S]*app_file:\s*index\.html[\s\S]*\n---/);
  assert.match(readme, /https:\/\/jarbird\.com\/calculator\//);
  assert.match(
    readme,
    /https:\/\/jarbird\.com\/app\/signup\?utm_source=huggingface&utm_medium=space&utm_campaign=live_spreads/,
  );
  assert.match(readme, /provider.*zdr.*true/);
  assert.doesNotMatch(readme, /JarBird/);
});

test("Hugging Face Space index.html fetches live sightings safely with required CTAs", () => {
  const html = fs.readFileSync(path.join(DIR, "index.html"), "utf8");
  assert.match(html, /https:\/\/jarbird\.com\/api\/v1\/sightings/);
  assert.match(html, /https:\/\/jarbird\.com\/calculator\//);
  assert.match(
    html,
    /https:\/\/jarbird\.com\/app\/signup\?utm_source=huggingface&amp;utm_medium=space&amp;utm_campaign=live_spreads/,
  );
  assert.doesNotMatch(html, /\.innerHTML\s*=/);
  assert.doesNotMatch(html, /JarBird/);
});
