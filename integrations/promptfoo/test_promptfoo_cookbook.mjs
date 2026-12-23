import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(DIR, "promptfooconfig.yaml");
const README_PATH = path.join(DIR, "README.md");

test("Promptfoo cookbook config defines OPENROUTER_BASE_URL swap, ZDR lane, and zero hardcoded secrets", () => {
  const yaml = fs.readFileSync(CONFIG_PATH, "utf8");
  const readme = fs.readFileSync(README_PATH, "utf8");

  assert.match(yaml, /^sharing:\s*false$/m);
  assert.match(yaml, /apiBaseUrl:\s*"\{\{env\.OPENROUTER_BASE_URL\}\}"/);
  assert.match(yaml, /apiKeyEnvar:\s*JARBIRD_API_KEY/);
  assert.match(yaml, /provider:\s*\n\s+zdr:\s*true/);
  assert.match(yaml, /openrouter:anthropic\/claude-sonnet-5\.5/);
  assert.doesNotMatch(yaml, /jb_[a-zA-Z0-9]{16,}/);
  assert.doesNotMatch(yaml, /sk-or-v1-[a-zA-Z0-9]+/);

  assert.match(readme, /OPENROUTER_BASE_URL="https:\/\/jarbird\.com\/api\/v1"/);
  assert.match(readme, /jarbird\.com\/safety/);
});
