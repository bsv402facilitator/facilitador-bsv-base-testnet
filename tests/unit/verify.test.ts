import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Transaction } from '@bsv/sdk';
import {
  base64ToHex,
  parseTransaction,
  sumOutputsToAddress,
  extractPayerAddress,
  verifyTransaction,
  getTransactionHex,
} from '../../src/facilitator/verify';
import {
  VerifyErrorCodes,
  type PaymentPayload,
  type PaymentRequirements,
} from '../../src/facilitator/types';

// Mock the logger to avoid console output during tests
vi.mock('../../src/facilitator/logger', () => ({
  log: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    request: vi.fn(),
    response: vi.fn(),
  },
}));

describe('verify.ts', () => {
  describe('base64ToHex', () => {
    it('should convert base64 to hex correctly', () => {
      // "Hello" in base64 is "SGVsbG8=" which is "48656c6c6f" in hex
      const result = base64ToHex('SGVsbG8=');
      expect(result).toBe('48656c6c6f');
    });

    it('should handle empty string', () => {
      const result = base64ToHex('');
      expect(result).toBe('');
    });

    it('should convert transaction-like base64', () => {
      // A simple hex string "deadbeef" in base64 is "3q2+7w=="
      const result = base64ToHex('3q2+7w==');
      expect(result).toBe('deadbeef');
    });
  });

  describe('parseTransaction', () => {
    it('should throw error for empty hex string', () => {
      expect(() => parseTransaction('')).toThrow();
    });

    it('should throw error for invalid hex', () => {
      expect(() => parseTransaction('not-valid-hex')).toThrow();
    });

    it('should throw error for transaction with no inputs', () => {
      // Version only
      expect(() => parseTransaction('01000000')).toThrow();
    });
  });

  describe('verifyTransaction', () => {
    const createMockPayload = (transactionBase64: string): PaymentPayload => ({
      x402Version: 1,
      scheme: 'exact',
      network: 'bsv-testnet',
      payload: {
        transaction: transactionBase64,
      },
    });

    const createMockRequirements = (
      payTo: string,
      maxAmountRequired: string
    ): PaymentRequirements => ({
      scheme: 'exact',
      network: 'bsv-testnet',
      maxAmountRequired,
      resource: 'https://example.com/api/data',
      payTo,
      maxTimeoutSeconds: 60,
    });

    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('should return invalid_format for invalid base64', () => {
      const payload = createMockPayload('not-valid-base64!!!');
      const requirements = createMockRequirements('mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef', '1000');

      const result = verifyTransaction(payload, requirements);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(VerifyErrorCodes.INVALID_FORMAT);
    });

    it('should return invalid_format for malformed transaction', () => {
      // Valid base64 but not a valid transaction
      const payload = createMockPayload('SGVsbG8gV29ybGQ='); // "Hello World"
      const requirements = createMockRequirements('mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef', '1000');

      const result = verifyTransaction(payload, requirements);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(VerifyErrorCodes.INVALID_FORMAT);
    });

    it('should return invalid_address when no outputs match payTo address', () => {
      // A minimal transaction hex that parses but has no matching outputs
      // This is a coinbase-like transaction with a P2PKH output to a different address
      const txHex =
        '0100000001' +
        '0000000000000000000000000000000000000000000000000000000000000000' +
        'ffffffff' +
        '04' +
        '01020304' +
        'ffffffff' +
        '01' +
        'e803000000000000' + // 1000 satoshis
        '19' +
        '76a914' +
        '1111111111111111111111111111111111111111' + // Different address
        '88ac' +
        '00000000';

      // Convert hex to base64
      const txBase64 = Buffer.from(txHex, 'hex').toString('base64');

      const payload = createMockPayload(txBase64);
      // Use a different address than what's in the transaction
      const requirements = createMockRequirements('mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef', '1000');

      const result = verifyTransaction(payload, requirements);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(VerifyErrorCodes.INVALID_ADDRESS);
    });
  });

  describe('getTransactionHex', () => {
    it('should convert payload transaction to hex', () => {
      const payload: PaymentPayload = {
        x402Version: 1,
        scheme: 'exact',
        network: 'bsv-testnet',
        payload: {
          transaction: '3q2+7w==', // "deadbeef" in base64
        },
      };

      const result = getTransactionHex(payload);
      expect(result).toBe('deadbeef');
    });
  });

  describe('error handling', () => {
    it('should handle errors gracefully and return invalid_format', () => {
      const payload: PaymentPayload = {
        x402Version: 1,
        scheme: 'exact',
        network: 'bsv-testnet',
        payload: {
          transaction: '', // Empty transaction
        },
      };

      const requirements: PaymentRequirements = {
        scheme: 'exact',
        network: 'bsv-testnet',
        maxAmountRequired: '1000',
        resource: 'https://example.com/api/data',
        payTo: 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef',
        maxTimeoutSeconds: 60,
      };

      const result = verifyTransaction(payload, requirements);

      expect(result.isValid).toBe(false);
      expect(result.invalidReason).toBe(VerifyErrorCodes.INVALID_FORMAT);
    });
  });

  describe('sumOutputsToAddress', () => {
    it('should return 0n for transaction with no matching outputs', () => {
      // Create a mock transaction with outputs to a different address
      const txHex =
        '0100000001' +
        '0000000000000000000000000000000000000000000000000000000000000000' +
        'ffffffff' +
        '04' +
        '01020304' +
        'ffffffff' +
        '01' +
        'e803000000000000' + // 1000 satoshis
        '19' +
        '76a914' +
        '1111111111111111111111111111111111111111' +
        '88ac' +
        '00000000';

      const tx = Transaction.fromHex(txHex);
      const result = sumOutputsToAddress(tx, 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef');

      expect(result).toBe(0n);
    });
  });

  describe('extractPayerAddress', () => {
    it('should return null for transaction without unlocking script', () => {
      // Create a minimal transaction where input has no unlocking script
      const txHex =
        '0100000001' +
        '0000000000000000000000000000000000000000000000000000000000000000' +
        'ffffffff' +
        '00' + // empty script
        'ffffffff' +
        '01' +
        'e803000000000000' +
        '19' +
        '76a914' +
        '1111111111111111111111111111111111111111' +
        '88ac' +
        '00000000';

      const tx = Transaction.fromHex(txHex);
      const result = extractPayerAddress(tx);

      // Should return null because unlocking script is empty
      expect(result).toBeNull();
    });
  });
});
