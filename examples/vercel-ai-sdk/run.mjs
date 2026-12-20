import { checkReceipt } from './jarbird.mjs'

const mode = process.argv.slice(2).join(' ')
if (!['--billable-buffered', '--billable-stream'].includes(mode)) {
  console.error('No request sent. Pick --billable-buffered or --billable-stream to send one paid prompt.')
  process.exitCode = 2
} else if (!process.env.JARBIRD_API_KEY?.trim()) {
  console.error('No request sent. Set JARBIRD_API_KEY first.')
  process.exitCode = 2
} else {
  try {
    const receipt = await checkReceipt({
      apiKey: process.env.JARBIRD_API_KEY,
      stream: mode === '--billable-stream',
    })
    console.log(JSON.stringify(receipt))
    if (!receipt.correct) process.exitCode = 1
  } catch {
    console.error('No confirmed result. Check Requests and billing before attempting another call.')
    process.exitCode = 1
  }
}
