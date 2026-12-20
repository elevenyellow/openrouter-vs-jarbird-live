import { replay } from './replay.mjs'

globalThis.fetch = () => { throw new Error('Network disabled') }

for (const side of ['openrouter','jarbird']) {
  const report = await replay(side)
  console.log(JSON.stringify({ synthetic: true, ...report }, null, 2))
  if (!report.correct) process.exitCode = 1
}
