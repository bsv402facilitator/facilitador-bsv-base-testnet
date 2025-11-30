/**
 * Transaction verification logic for BSV testnet
 * Validates BSV transactions without broadcasting to the blockchain
 */

import { Transaction, Hash, BigNumber, PublicKey } from '@bsv/sdk';
import { Buffer } from 'node:buffer';
import {
  type PaymentRequirements,
  type PaymentPayload,
  type VerifyResponse,
  VerifyErrorCodes,
} from './types';
import { log } from './logger';

/**
 * Convert base64 string to hexadecimal string
 * Uses Buffer from Node.js (available via nodejs_compat_v2 in Cloudflare Workers)
 */
export function base64ToHex(base64: string): string {
  return Buffer.from(base64, 'base64').toString('hex');
}

/**
 * Parse a raw transaction from hex string
 * @throws Error if transaction is malformed
 */
export function parseTransaction(txHex: string): Transaction {
  const tx = Transaction.fromHex(txHex);

  // Validate basic structure
  if (!tx.inputs || tx.inputs.length === 0) {
    throw new Error('Transaction has no inputs');
  }
  if (!tx.outputs || tx.outputs.length === 0) {
    throw new Error('Transaction has no outputs');
  }

  return tx;
}

/**
 * Check if a locking script is a P2PKH script that pays to the given address
 */
function isP2PKHToAddress(lockingScript: { toHex: () => string }, targetAddress: string): boolean {
  try {
    const scriptHex = lockingScript.toHex();
    // P2PKH script format: OP_DUP OP_HASH160 <20 bytes pubkey hash> OP_EQUALVERIFY OP_CHECKSIG
    // Hex: 76 a9 14 <40 hex chars = 20 bytes> 88 ac

    if (scriptHex.length !== 50) return false; // 25 bytes = 50 hex chars
    if (!scriptHex.startsWith('76a914')) return false;
    if (!scriptHex.endsWith('88ac')) return false;

    // Extract pubkey hash from script
    const pubkeyHash = scriptHex.slice(6, 46);

    // Derive address from pubkey hash and compare
    // BSV testnet addresses start with 'm' or 'n', mainnet with '1'
    const derivedAddress = pubkeyHashToAddress(pubkeyHash, true); // true for testnet

    return derivedAddress === targetAddress;
  } catch {
    return false;
  }
}

/**
 * Convert a pubkey hash to a BSV address
 * @param pubkeyHash - 20 byte pubkey hash as hex string
 * @param testnet - true for testnet, false for mainnet
 */
function pubkeyHashToAddress(pubkeyHash: string, testnet: boolean = true): string {
  // Version byte: 0x6f for testnet, 0x00 for mainnet
  const versionByte = testnet ? '6f' : '00';
  const payload = versionByte + pubkeyHash;

  // Double SHA256 for checksum using @bsv/sdk Hash
  const payloadBytes = Array.from(Buffer.from(payload, 'hex'));
  const checksum = Hash.hash256(payloadBytes);
  const checksumHex = Buffer.from(checksum).toString('hex').slice(0, 8);

  // Base58 encode with checksum
  const fullPayload = payload + checksumHex;
  return base58Encode(Buffer.from(fullPayload, 'hex'));
}

/**
 * Base58 encode a buffer
 */
function base58Encode(buffer: Buffer): string {
  const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

  let num = BigInt('0x' + buffer.toString('hex'));
  let result = '';

  while (num > 0n) {
    const remainder = num % 58n;
    num = num / 58n;
    result = ALPHABET[Number(remainder)] + result;
  }

  // Add leading zeros
  for (const byte of buffer) {
    if (byte === 0) {
      result = '1' + result;
    } else {
      break;
    }
  }

  return result;
}

/**
 * Sum all outputs that pay to the specified address
 * @returns Total satoshis paid to the address
 */
export function sumOutputsToAddress(tx: Transaction, targetAddress: string): bigint {
  let total = 0n;

  for (const output of tx.outputs) {
    if (output.lockingScript && isP2PKHToAddress(output.lockingScript, targetAddress)) {
      // satoshis can be number or BigNumber
      const satoshis =
        typeof output.satoshis === 'object' && output.satoshis !== null
          ? BigInt((output.satoshis as BigNumber).toString())
          : BigInt(output.satoshis ?? 0);
      total += satoshis;
    }
  }

  return total;
}

/**
 * Extract payer address from transaction inputs
 * Uses the first input's source transaction output to derive the sender address
 *
 * Note: For BSV, the payer is typically identified from the input's unlocking script
 * which contains the signature and public key
 */
export function extractPayerAddress(tx: Transaction): string | null {
  try {
    // Get the first input
    const firstInput = tx.inputs[0];
    if (!firstInput || !firstInput.unlockingScript) {
      return null;
    }

    // P2PKH unlocking script format: <signature> <pubkey>
    // We need to extract the public key and derive the address from it
    const unlockingScriptHex = firstInput.unlockingScript.toHex();

    // Parse the script to get the public key
    // Format: <sig length> <signature> <pubkey length> <pubkey>
    const pubkey = extractPublicKeyFromUnlockingScript(unlockingScriptHex);
    if (!pubkey) {
      return null;
    }

    // Derive address from public key
    return publicKeyToAddress(pubkey, true); // true for testnet
  } catch (error) {
    log.warn('extract_payer_failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return null;
  }
}

/**
 * Extract public key from P2PKH unlocking script
 * Format: <signature length byte> <signature> <pubkey length byte> <pubkey>
 */
function extractPublicKeyFromUnlockingScript(scriptHex: string): string | null {
  try {
    let offset = 0;

    // Read signature length (first byte)
    const sigLength = parseInt(scriptHex.slice(offset, offset + 2), 16);
    offset += 2;

    // Skip signature
    offset += sigLength * 2;

    // Read pubkey length
    const pubkeyLength = parseInt(scriptHex.slice(offset, offset + 2), 16);
    offset += 2;

    // Standard compressed pubkey is 33 bytes, uncompressed is 65 bytes
    if (pubkeyLength !== 33 && pubkeyLength !== 65) {
      return null;
    }

    // Extract pubkey
    const pubkey = scriptHex.slice(offset, offset + pubkeyLength * 2);

    return pubkey;
  } catch {
    return null;
  }
}

/**
 * Convert a public key to a BSV address
 */
function publicKeyToAddress(pubkeyHex: string, testnet: boolean = true): string {
  try {
    // Use @bsv/sdk PublicKey to handle the conversion
    const pubkey = PublicKey.fromString(pubkeyHex);
    const hash = pubkey.toHash();

    // Convert hash (string or number[]) to hex string
    let hashHex: string;
    if (typeof hash === 'string') {
      hashHex = hash;
    } else {
      hashHex = Buffer.from(hash as number[]).toString('hex');
    }

    return pubkeyHashToAddress(hashHex, testnet);
  } catch {
    // Fallback: manual hash computation using Hash.hash160
    try {
      const pubkeyBytes = Array.from(Buffer.from(pubkeyHex, 'hex'));
      const hash160 = Hash.hash160(pubkeyBytes);
      const hashHex = Buffer.from(hash160 as number[]).toString('hex');
      return pubkeyHashToAddress(hashHex, testnet);
    } catch {
      return '';
    }
  }
}

/**
 * Verify a BSV transaction against payment requirements
 *
 * Validation steps:
 * 1. Decode base64 transaction to hex
 * 2. Parse transaction structure
 * 3. Validate outputs pay to correct address
 * 4. Verify amount meets requirements
 * 5. Extract payer address
 */
export function verifyTransaction(
  payload: PaymentPayload,
  requirements: PaymentRequirements
): VerifyResponse {
  try {
    // Step 1: Convert base64 to hex
    log.info('verify_start', {
      network: payload.network,
      payTo: requirements.payTo,
      maxAmountRequired: requirements.maxAmountRequired,
    });

    let txHex: string;
    try {
      txHex = base64ToHex(payload.payload.transaction);
    } catch {
      log.warn('verify_invalid_base64');
      return {
        isValid: false,
        invalidReason: VerifyErrorCodes.INVALID_FORMAT,
      };
    }

    // Step 2: Parse transaction
    let tx: Transaction;
    try {
      tx = parseTransaction(txHex);
    } catch (error) {
      log.warn('verify_parse_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return {
        isValid: false,
        invalidReason: VerifyErrorCodes.INVALID_FORMAT,
      };
    }

    // Step 3: Validate outputs to correct address
    const totalToPayee = sumOutputsToAddress(tx, requirements.payTo);

    if (totalToPayee === 0n) {
      log.warn('verify_no_outputs_to_address', {
        payTo: requirements.payTo,
      });
      return {
        isValid: false,
        invalidReason: VerifyErrorCodes.INVALID_ADDRESS,
      };
    }

    // Step 4: Verify amount
    const requiredAmount = BigInt(requirements.maxAmountRequired);

    if (totalToPayee < requiredAmount) {
      log.warn('verify_insufficient_amount', {
        required: requiredAmount.toString(),
        received: totalToPayee.toString(),
      });
      return {
        isValid: false,
        invalidReason: VerifyErrorCodes.INVALID_AMOUNT,
      };
    }

    // Step 5: Extract payer address
    const payer = extractPayerAddress(tx);

    log.info('verify_success', {
      totalPaid: totalToPayee.toString(),
      payer,
    });

    return {
      isValid: true,
      payer: payer ?? undefined,
    };
  } catch (error) {
    log.error('verify_unexpected_error', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return {
      isValid: false,
      invalidReason: VerifyErrorCodes.INVALID_FORMAT,
    };
  }
}

/**
 * Get the raw hex transaction from a PaymentPayload
 * Utility function for use with settle operations
 */
export function getTransactionHex(payload: PaymentPayload): string {
  return base64ToHex(payload.payload.transaction);
}
