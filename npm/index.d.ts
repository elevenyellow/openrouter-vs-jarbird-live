export interface StreamReceipt {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number | null
  cacheWriteTokens: number | null
  reasoningTokens: number | null
  billedUsd: number
}

export class ReceiptError extends Error {}

/** Consume one raw Chat Completions SSE body. Reject incomplete or unsupported receipts. */
export function readStreamReceipt(
  source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>
): Promise<StreamReceipt>
