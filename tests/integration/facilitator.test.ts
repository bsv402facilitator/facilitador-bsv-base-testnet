import { describe, it, expect, vi, beforeEach } from 'vitest';
import app from '../../src/facilitator/index';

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

// Mock WhatsOnChain to avoid real network calls
vi.mock('../../src/facilitator/whats-on-chain', () => ({
  broadcastTransaction: vi.fn().mockResolvedValue({
    success: true,
    txid: 'mock-txid-12345',
  }),
}));

describe('Facilitator API Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /', () => {
    it('should return health check status', async () => {
      const res = await app.request('/');
      const data = (await res.json()) as { status: string; service: string; network: string };

      expect(res.status).toBe(200);
      expect(data).toEqual({
        status: 'ok',
        service: 'facilitador-bsv-x402',
        network: 'bsv-testnet',
      });
    });
  });

  describe('GET /supported', () => {
    it('should return supported networks', async () => {
      const res = await app.request('/supported');
      const data = (await res.json()) as { networks: string[] };

      expect(res.status).toBe(200);
      expect(data).toEqual({
        networks: ['bsv-testnet'],
      });
    });
  });

  describe('POST /verify', () => {
    it('should return 400 for invalid request body', async () => {
      const res = await app.request('/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as { isValid: boolean; invalidReason: string };

      expect(res.status).toBe(400);
      expect(data.isValid).toBe(false);
      expect(data.invalidReason).toBe('invalid_format');
    });

    it('should return invalid_format for malformed transaction', async () => {
      const res = await app.request('/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          payload: {
            x402Version: 1,
            scheme: 'exact',
            network: 'bsv-testnet',
            payload: {
              transaction: 'SGVsbG8gV29ybGQ=', // "Hello World" - not a valid transaction
            },
          },
          paymentRequirements: {
            scheme: 'exact',
            network: 'bsv-testnet',
            maxAmountRequired: '1000',
            resource: 'https://example.com/api/data',
            payTo: 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef',
            maxTimeoutSeconds: 60,
          },
        }),
      });
      const data = (await res.json()) as { isValid: boolean; invalidReason: string };

      expect(res.status).toBe(200);
      expect(data.isValid).toBe(false);
      expect(data.invalidReason).toBe('invalid_format');
    });

    it('should validate correct request structure', async () => {
      // A minimal but parseable transaction (coinbase-like)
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

      const txBase64 = Buffer.from(txHex, 'hex').toString('base64');

      const res = await app.request('/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          payload: {
            x402Version: 1,
            scheme: 'exact',
            network: 'bsv-testnet',
            payload: {
              transaction: txBase64,
            },
          },
          paymentRequirements: {
            scheme: 'exact',
            network: 'bsv-testnet',
            maxAmountRequired: '1000',
            resource: 'https://example.com/api/data',
            payTo: 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef',
            maxTimeoutSeconds: 60,
          },
        }),
      });
      const data = (await res.json()) as { isValid: boolean; invalidReason: string };

      expect(res.status).toBe(200);
      // The transaction doesn't pay to the right address, so it should be invalid
      expect(data.isValid).toBe(false);
      expect(data.invalidReason).toBe('invalid_address');
    });
  });

  describe('POST /settle', () => {
    it('should return 400 for invalid request body', async () => {
      const res = await app.request('/settle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as { success: boolean; errorReason: string; network: string };

      expect(res.status).toBe(400);
      expect(data.success).toBe(false);
      expect(data.errorReason).toBe('invalid_format');
      expect(data.network).toBe('bsv-testnet');
    });

    it('should return error for malformed transaction', async () => {
      const res = await app.request('/settle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          payload: {
            x402Version: 1,
            scheme: 'exact',
            network: 'bsv-testnet',
            payload: {
              transaction: 'SGVsbG8gV29ybGQ=', // "Hello World" - not a valid transaction
            },
          },
          paymentRequirements: {
            scheme: 'exact',
            network: 'bsv-testnet',
            maxAmountRequired: '1000',
            resource: 'https://example.com/api/data',
            payTo: 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef',
            maxTimeoutSeconds: 60,
          },
        }),
      });
      const data = (await res.json()) as { success: boolean; errorReason: string; network: string };

      expect(res.status).toBe(200);
      expect(data.success).toBe(false);
      expect(data.errorReason).toBe('invalid_format');
      expect(data.network).toBe('bsv-testnet');
    });

    it('should validate settle request structure', async () => {
      const res = await app.request('/settle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          payload: {
            x402Version: 1,
            scheme: 'exact',
            network: 'bsv-testnet',
            payload: {
              transaction: 'invalid-base64!!!',
            },
          },
          paymentRequirements: {
            scheme: 'exact',
            network: 'bsv-testnet',
            maxAmountRequired: '1000',
            resource: 'https://example.com/api/data',
            payTo: 'mzBc4XEFSdzCDcTxAgf6EZXgsZWpztRhef',
            maxTimeoutSeconds: 60,
          },
        }),
      });
      const data = (await res.json()) as { success: boolean; network: string };

      expect(res.status).toBe(200);
      expect(data.success).toBe(false);
      expect(data.network).toBe('bsv-testnet');
    });
  });

  describe('404 handling', () => {
    it('should return 404 for unknown routes', async () => {
      const res = await app.request('/unknown-route');
      const data = (await res.json()) as { error: string };

      expect(res.status).toBe(404);
      expect(data.error).toBe('Not found');
    });
  });

  describe('CORS', () => {
    it('should include CORS headers', async () => {
      const res = await app.request('/supported', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://example.com',
          'Access-Control-Request-Method': 'GET',
        },
      });

      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(res.headers.get('Access-Control-Allow-Methods')).toContain('GET');
      expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    });
  });
});
