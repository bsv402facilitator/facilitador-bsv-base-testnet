import { SettleErrorCodes, type SettleErrorCode } from './types';
import { log } from './logger';

/**
 * WhatsOnChain API client for BSV testnet
 * Handles transaction broadcast with retry logic and exponential backoff
 */

const WOC_TESTNET_BASE = 'https://api.whatsonchain.com/v1/bsv/test';

/**
 * Configuration for retry logic
 */
interface RetryConfig {
  maxRetries: number;
  initialDelayMs: number;
  maxDelayMs: number;
}

const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  initialDelayMs: 1000,
  maxDelayMs: 10000,
};

/**
 * Result of a broadcast operation
 */
export interface BroadcastResult {
  success: boolean;
  txid?: string;
  errorCode?: SettleErrorCode;
  errorMessage?: string;
}

/**
 * Sleep utility for retry delays
 * Uses globalThis.setTimeout for Cloudflare Workers compatibility
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

/**
 * Calculate exponential backoff delay
 */
function getBackoffDelay(attempt: number, config: RetryConfig): number {
  const delay = config.initialDelayMs * Math.pow(2, attempt);
  return Math.min(delay, config.maxDelayMs);
}

/**
 * Check if error message indicates transaction already broadcast
 */
function isAlreadyBroadcast(errorMessage: string): boolean {
  const alreadyBroadcastPatterns = [
    'Transaction already in the mempool',
    'txn-already-known',
    'Transaction already exists',
    'already in block chain',
  ];
  return alreadyBroadcastPatterns.some((pattern) =>
    errorMessage.toLowerCase().includes(pattern.toLowerCase())
  );
}

/**
 * Check if error indicates missing/spent inputs (non-retryable)
 */
function isMissingInputs(errorMessage: string): boolean {
  const missingInputPatterns = ['Missing inputs', 'bad-txns-inputs-spent', 'txn-mempool-conflict'];
  return missingInputPatterns.some((pattern) =>
    errorMessage.toLowerCase().includes(pattern.toLowerCase())
  );
}

/**
 * Check if error is retryable (5xx, rate limit, network issues)
 */
function isRetryableError(status: number, errorMessage: string): boolean {
  // Server errors are retryable
  if (status >= 500) return true;

  // Rate limit (429) is retryable
  if (status === 429) return true;

  // Network errors are retryable
  if (errorMessage.toLowerCase().includes('network')) return true;

  return false;
}

/**
 * Broadcast a raw transaction to BSV testnet via WhatsOnChain
 *
 * @param txHex - Raw transaction in hexadecimal format
 * @param config - Optional retry configuration
 * @returns BroadcastResult with success status and txid or error info
 */
export async function broadcastTransaction(
  txHex: string,
  config: RetryConfig = DEFAULT_RETRY_CONFIG
): Promise<BroadcastResult> {
  const url = `${WOC_TESTNET_BASE}/tx/raw`;

  for (let attempt = 0; attempt <= config.maxRetries; attempt++) {
    try {
      log.info('broadcast_attempt', {
        attempt: attempt + 1,
        maxRetries: config.maxRetries + 1,
        txHexLength: txHex.length,
      });

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ txhex: txHex }),
      });

      const responseText = await response.text();

      // Success - txid is returned as plain text
      if (response.ok) {
        const txid = responseText.trim();
        log.info('broadcast_success', { txid });
        return {
          success: true,
          txid,
        };
      }

      // Handle specific error cases
      const errorMessage = responseText.trim();

      // Check if already broadcast (not an error for our purposes)
      if (isAlreadyBroadcast(errorMessage)) {
        log.warn('broadcast_already_exists', { errorMessage });
        return {
          success: false,
          errorCode: SettleErrorCodes.ALREADY_BROADCAST,
          errorMessage: 'Transaction already in blockchain',
        };
      }

      // Check for non-retryable errors (missing inputs, double spend)
      if (isMissingInputs(errorMessage)) {
        log.error('broadcast_invalid_inputs', { errorMessage });
        return {
          success: false,
          errorCode: SettleErrorCodes.BROADCAST_FAILED,
          errorMessage: errorMessage,
        };
      }

      // Check if error is retryable
      if (isRetryableError(response.status, errorMessage)) {
        if (attempt < config.maxRetries) {
          const delay = getBackoffDelay(attempt, config);
          log.warn('broadcast_retry', {
            attempt: attempt + 1,
            delay,
            status: response.status,
            errorMessage,
          });
          await sleep(delay);
          continue;
        }
      }

      // Non-retryable error or max retries exceeded
      log.error('broadcast_failed', {
        status: response.status,
        errorMessage,
        attempt: attempt + 1,
      });

      return {
        success: false,
        errorCode: SettleErrorCodes.BROADCAST_FAILED,
        errorMessage: errorMessage,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      // Network errors are retryable
      if (attempt < config.maxRetries) {
        const delay = getBackoffDelay(attempt, config);
        log.warn('broadcast_network_error_retry', {
          attempt: attempt + 1,
          delay,
          error: errorMessage,
        });
        await sleep(delay);
        continue;
      }

      log.error('broadcast_network_error', { error: errorMessage });

      return {
        success: false,
        errorCode: SettleErrorCodes.NETWORK_ERROR,
        errorMessage: `Network error: ${errorMessage}`,
      };
    }
  }

  // Should not reach here, but just in case
  return {
    success: false,
    errorCode: SettleErrorCodes.NETWORK_ERROR,
    errorMessage: 'Max retries exceeded',
  };
}

/**
 * Get transaction details from WhatsOnChain (for verification if needed)
 */
export async function getTransaction(txid: string): Promise<{ found: boolean; raw?: string }> {
  const url = `${WOC_TESTNET_BASE}/tx/${txid}/hex`;

  try {
    const response = await fetch(url);

    if (response.ok) {
      const raw = await response.text();
      return { found: true, raw: raw.trim() };
    }

    return { found: false };
  } catch {
    return { found: false };
  }
}
