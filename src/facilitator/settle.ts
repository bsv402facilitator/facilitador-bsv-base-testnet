/**
 * Transaction settlement logic for BSV testnet
 * Broadcasts verified transactions to the blockchain via WhatsOnChain
 */

import {
  type PaymentPayload,
  type PaymentRequirements,
  type SettleResponse,
  SettleErrorCodes,
} from './types';
import { broadcastTransaction } from './whats-on-chain';
import {
  verifyTransaction,
  getTransactionHex,
  extractPayerAddress,
  parseTransaction,
} from './verify';
import { log } from './logger';

/**
 * Settle a BSV transaction by broadcasting it to the blockchain
 *
 * Settlement steps:
 * 1. Re-verify the transaction (ensures validity before broadcast)
 * 2. Convert transaction to hex format
 * 3. Broadcast via WhatsOnChain API
 * 4. Return txid on success, error details on failure
 *
 * @param payload - Payment payload containing the transaction
 * @param requirements - Payment requirements to verify against
 * @returns SettleResponse with success status and txid or error info
 */
export async function settleTransaction(
  payload: PaymentPayload,
  requirements: PaymentRequirements
): Promise<SettleResponse> {
  log.info('settle_start', {
    network: payload.network,
    payTo: requirements.payTo,
    maxAmountRequired: requirements.maxAmountRequired,
  });

  // Step 1: Re-verify the transaction before broadcast
  const verifyResult = verifyTransaction(payload, requirements);

  if (!verifyResult.isValid) {
    log.warn('settle_verification_failed', {
      invalidReason: verifyResult.invalidReason,
    });
    return {
      success: false,
      errorReason: verifyResult.invalidReason,
      network: 'bsv-testnet',
    };
  }

  // Step 2: Get transaction hex
  let txHex: string;
  try {
    txHex = getTransactionHex(payload);
  } catch (error) {
    log.error('settle_hex_conversion_failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return {
      success: false,
      errorReason: SettleErrorCodes.BROADCAST_FAILED,
      network: 'bsv-testnet',
    };
  }

  // Step 3: Broadcast to blockchain
  const broadcastResult = await broadcastTransaction(txHex);

  // Step 4: Return response based on broadcast result
  if (broadcastResult.success) {
    log.info('settle_success', {
      txid: broadcastResult.txid,
      payer: verifyResult.payer,
    });
    return {
      success: true,
      transaction: broadcastResult.txid,
      payer: verifyResult.payer,
      network: 'bsv-testnet',
    };
  }

  // Handle broadcast failure
  log.warn('settle_broadcast_failed', {
    errorCode: broadcastResult.errorCode,
    errorMessage: broadcastResult.errorMessage,
  });

  return {
    success: false,
    errorReason: broadcastResult.errorCode ?? SettleErrorCodes.BROADCAST_FAILED,
    network: 'bsv-testnet',
  };
}

/**
 * Extract payer address from a payment payload
 * Utility function for settle operations
 */
export function getPayerFromPayload(payload: PaymentPayload): string | undefined {
  try {
    const txHex = getTransactionHex(payload);
    const tx = parseTransaction(txHex);
    return extractPayerAddress(tx) ?? undefined;
  } catch {
    return undefined;
  }
}
