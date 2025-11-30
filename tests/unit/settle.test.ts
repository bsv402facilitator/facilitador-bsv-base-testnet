import { describe, it, expect, vi, beforeEach } from 'vitest';
import { settleTransaction, getPayerFromPayload } from '../../src/facilitator/settle';
import {
  SettleErrorCodes,
  VerifyErrorCodes,
  type PaymentPayload,
  type PaymentRequirements,
} from '../../src/facilitator/types';
import * as whatsOnChain from '../../src/facilitator/whats-on-chain';
import * as verify from '../../src/facilitator/verify';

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

// Mock WhatsOnChain module
vi.mock('../../src/facilitator/whats-on-chain', () => ({
  broadcastTransaction: vi.fn(),
}));

describe('settle.ts', () => {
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

  describe('settleTransaction', () => {
    it('should return error when verification fails', async () => {
      // Use invalid base64 that will fail verification
      const payload = createMockPayload('not-valid-base64!!!');
      const requirements = createMockRequirements('mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef', '1000');

      const result = await settleTransaction(payload, requirements);

      expect(result.success).toBe(false);
      expect(result.errorReason).toBe(VerifyErrorCodes.INVALID_FORMAT);
      expect(result.network).toBe('bsv-testnet');
      // Should not attempt broadcast when verification fails
      expect(whatsOnChain.broadcastTransaction).not.toHaveBeenCalled();
    });

    it('should return success with txid when broadcast succeeds', async () => {
      // Create a valid transaction that passes verification
      // We'll spy on verifyTransaction to return a valid result
      const verifyTransactionSpy = vi.spyOn(verify, 'verifyTransaction').mockReturnValue({
        isValid: true,
        payer: 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef',
      });

      const getTransactionHexSpy = vi
        .spyOn(verify, 'getTransactionHex')
        .mockReturnValue('deadbeef');

      vi.mocked(whatsOnChain.broadcastTransaction).mockResolvedValue({
        success: true,
        txid: 'abc123def456',
      });

      const payload = createMockPayload('3q2+7w==');
      const requirements = createMockRequirements('mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef', '1000');

      const result = await settleTransaction(payload, requirements);

      expect(result.success).toBe(true);
      expect(result.transaction).toBe('abc123def456');
      expect(result.payer).toBe('mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef');
      expect(result.network).toBe('bsv-testnet');
      expect(whatsOnChain.broadcastTransaction).toHaveBeenCalledWith('deadbeef');

      verifyTransactionSpy.mockRestore();
      getTransactionHexSpy.mockRestore();
    });

    it('should return broadcast_failed when broadcast fails', async () => {
      const verifyTransactionSpy = vi.spyOn(verify, 'verifyTransaction').mockReturnValue({
        isValid: true,
        payer: 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef',
      });

      const getTransactionHexSpy = vi
        .spyOn(verify, 'getTransactionHex')
        .mockReturnValue('deadbeef');

      vi.mocked(whatsOnChain.broadcastTransaction).mockResolvedValue({
        success: false,
        errorCode: SettleErrorCodes.BROADCAST_FAILED,
        errorMessage: 'Transaction rejected',
      });

      const payload = createMockPayload('3q2+7w==');
      const requirements = createMockRequirements('mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef', '1000');

      const result = await settleTransaction(payload, requirements);

      expect(result.success).toBe(false);
      expect(result.errorReason).toBe(SettleErrorCodes.BROADCAST_FAILED);
      expect(result.network).toBe('bsv-testnet');

      verifyTransactionSpy.mockRestore();
      getTransactionHexSpy.mockRestore();
    });

    it('should return already_broadcast when transaction already exists', async () => {
      const verifyTransactionSpy = vi.spyOn(verify, 'verifyTransaction').mockReturnValue({
        isValid: true,
        payer: 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef',
      });

      const getTransactionHexSpy = vi
        .spyOn(verify, 'getTransactionHex')
        .mockReturnValue('deadbeef');

      vi.mocked(whatsOnChain.broadcastTransaction).mockResolvedValue({
        success: false,
        errorCode: SettleErrorCodes.ALREADY_BROADCAST,
        errorMessage: 'Transaction already in blockchain',
      });

      const payload = createMockPayload('3q2+7w==');
      const requirements = createMockRequirements('mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef', '1000');

      const result = await settleTransaction(payload, requirements);

      expect(result.success).toBe(false);
      expect(result.errorReason).toBe(SettleErrorCodes.ALREADY_BROADCAST);
      expect(result.network).toBe('bsv-testnet');

      verifyTransactionSpy.mockRestore();
      getTransactionHexSpy.mockRestore();
    });

    it('should return network_error when network fails', async () => {
      const verifyTransactionSpy = vi.spyOn(verify, 'verifyTransaction').mockReturnValue({
        isValid: true,
        payer: 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef',
      });

      const getTransactionHexSpy = vi
        .spyOn(verify, 'getTransactionHex')
        .mockReturnValue('deadbeef');

      vi.mocked(whatsOnChain.broadcastTransaction).mockResolvedValue({
        success: false,
        errorCode: SettleErrorCodes.NETWORK_ERROR,
        errorMessage: 'Network error: Connection refused',
      });

      const payload = createMockPayload('3q2+7w==');
      const requirements = createMockRequirements('mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef', '1000');

      const result = await settleTransaction(payload, requirements);

      expect(result.success).toBe(false);
      expect(result.errorReason).toBe(SettleErrorCodes.NETWORK_ERROR);
      expect(result.network).toBe('bsv-testnet');

      verifyTransactionSpy.mockRestore();
      getTransactionHexSpy.mockRestore();
    });

    it('should handle hex conversion failure', async () => {
      const verifyTransactionSpy = vi.spyOn(verify, 'verifyTransaction').mockReturnValue({
        isValid: true,
        payer: 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef',
      });

      const getTransactionHexSpy = vi.spyOn(verify, 'getTransactionHex').mockImplementation(() => {
        throw new Error('Invalid base64');
      });

      const payload = createMockPayload('invalid');
      const requirements = createMockRequirements('mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef', '1000');

      const result = await settleTransaction(payload, requirements);

      expect(result.success).toBe(false);
      expect(result.errorReason).toBe(SettleErrorCodes.BROADCAST_FAILED);
      expect(result.network).toBe('bsv-testnet');

      verifyTransactionSpy.mockRestore();
      getTransactionHexSpy.mockRestore();
    });
  });

  describe('getPayerFromPayload', () => {
    it('should return undefined for invalid payload', () => {
      const payload = createMockPayload('not-valid');

      const result = getPayerFromPayload(payload);

      expect(result).toBeUndefined();
    });
  });
});
