import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const read = file => readFileSync(file, 'utf8')
const pkg = new URL('../../package.json', import.meta.resolve('promptfoo'))
const { version, bin } = JSON.parse(read(pkg))
assert.equal(version, '0.128.0')
const cli = fileURLToPath(new URL(bin.promptfoo, pkg))
const fixture = new URL('./fixture.mjs', import.meta.url).href
const yaml = read(new URL('./jarbird.example.yaml', import.meta.url))
assert.equal(yaml.match(/https:\/\/jarbird\.com\/api\/v1/g)?.length, 1)
const local = yaml.replace('https://jarbird.com/', 'https://jarbird.invalid/')
const charges = { small: 0.00005, zero: 0, boundary: 0.001, over: 0.0011 }
for (const scenario of [...Object.keys(charges), 'missing', 'invalid', 'generic', 'rate-limit', 'no-key']) {
  const cwd = mkdtempSync(join(tmpdir(), 'receipt-eval-'))
  try {
    const config = scenario === 'generic' ? local.replace('openrouter:', 'openai:chat:') : local
    writeFileSync(join(cwd, 'config.yaml'), config)
    const result = spawnSync(process.execPath, [
      '--import', fixture, cli, 'eval', '-c', 'config.yaml', '--no-cache', '--no-share',
      '--no-write', '--safe-mode', '--max-concurrency', '1', '--no-progress-bar', '-o', 'report.json',
    ], {
      cwd, timeout: 30000,
      env: {
        HOME: cwd, USERPROFILE: cwd, TMPDIR: cwd, FIXTURE: scenario,
        PROMPTFOO_DISABLE_TELEMETRY: '1', PROMPTFOO_DISABLE_UPDATE: '1',
        PROMPTFOO_DISABLE_REMOTE_GENERATION: '1', PROMPTFOO_CONFIG_DIR: cwd,
        OPENAI_API_KEY: 'dummy-openai', OPENROUTER_API_KEY: 'dummy-openrouter',
        OPENAI_ORGANIZATION: 'other', OPENAI_API_HOST: 'other.invalid',
        OPENAI_BASE_URL: 'https://other.invalid/v1', OPENAI_API_BASE_URL: 'https://other.invalid/v1',
        ...(scenario === 'no-key' ? {} : { JARBIRD_API_KEY: 'dummy-jarbird' }),
      },
    })
    if (result.error) throw result.error
    const output = String(result.stdout) + String(result.stderr)
    assert.ok(!/dummy-(openai|openrouter|jarbird)/.test(output))
    assert.equal(read(join(cwd, 'opt-out')), 'checked\n')
    if (scenario === 'no-key') {
      assert.equal(result.status, 1)
      assert.match(output, /Missing JARBIRD_API_KEY/)
      assert.ok(!existsSync(join(cwd, 'calls')))
      console.log('Verified no-key → stopped')
      continue
    }
    assert.equal(read(join(cwd, 'calls')), 'attempt\nchecked\n', scenario)
    const rows = JSON.parse(read(join(cwd, 'report.json'))).results.results
    assert.equal(rows.length, 1)
    const row = rows[0]
    const expected = charges[scenario]
    const passes = expected !== undefined && expected <= 0.001
    assert.equal(row.success, passes)
    assert.equal(result.status, passes ? 0 : 100)
    assert.equal(row.response?.cost, expected)
    assert.equal(row.response?.metadata?.openrouter?.accountCharge, expected)
    if (expected !== undefined) {
      assert.deepEqual(row.gradingResult.componentResults.map(r => r.pass), [true, passes])
    } else {
      if (scenario === 'missing') assert.equal(row.cost, 0) // aggregate default, no receipt
      assert.match(row.error, scenario === 'rate-limit' ? /429/ : /providers that do not return cost/)
    }
    console.log('Verified', scenario, '→', passes ? 'pass' : scenario === 'over' ? 'fail' : 'error')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
