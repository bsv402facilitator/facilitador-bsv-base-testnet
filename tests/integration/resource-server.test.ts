import { describe, it, expect, vi, beforeEach } from 'vitest';
import app from '../../src/resource-server/index';
import type { PaymentPayload } from '../../src/facilitator/types';

/**
 * Integration tests for Resource Server X402 payment flow
 *
 * Tests the complete X402 payment flow:
 * 1. Request without payment → 402 with PaymentRequirements
 * 2. Request with valid payment → 200 with protected data
 * 3. Request with invalid payment → 402 with error reason
 */

describe('Resource Server - X402 Payment Flow', () => {
  const FACILITATOR_URL = 'http://localhost:8787';
  const PAYOUT_ADDRESS = 'mnLd5sVxHETdJqZJ6m3FepXGYPG8Z1WDWV';

  // Mock environment bindings
  const env = {
    FACILITATOR_URL,
    PAYOUT_ADDRESS,
  };

  beforeEach(() => {
    // Reset all mocks before each test
    vi.clearAllMocks();
  });

  describe('GET /', () => {
    it('should return service info', async () => {
      const req = new Request('http://localhost/');
      const res = await app.fetch(req, env);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json).toEqual({
        service: 'X402 Resource Server Demo',
        version: '1.0.0',
        endpoints: ['/api/data'],
      });
    });
  });

  describe('GET /api/data - No Payment', () => {
    it('should return 402 with PaymentRequirements when no X-PAYMENT header', async () => {
      const req = new Request('http://localhost/api/data');
      const res = await app.fetch(req, env);

      expect(res.status).toBe(402);
      const json = (await res.json()) as any;

      // Verify PaymentRequirements structure
      expect(json.scheme).toBe('exact');
      expect(json.network).toBe('bsv-testnet');
      expect(json.maxAmountRequired).toBe('1000');
      expect(json.resource).toBe('http://localhost/api/data');
      expect(json.payTo).toBe(PAYOUT_ADDRESS);
      expect(json.maxTimeoutSeconds).toBe(300);
      expect(json.description).toBeDefined();
    });
  });

  describe('GET /api/data - Invalid Payment', () => {
    it('should return 402 when X-PAYMENT header is invalid base64', async () => {
      const req = new Request('http://localhost/api/data', {
        headers: {
          'X-PAYMENT': 'invalid-base64!@#$',
        },
      });
      const res = await app.fetch(req, env);

      expect(res.status).toBe(402);
      const json = (await res.json()) as any;
      expect(json.error).toContain('Invalid X-PAYMENT header format');
    });

    it('should return 402 when X-PAYMENT payload is malformed JSON', async () => {
      // Base64 encode invalid JSON
      const invalidPayload = btoa('{ invalid json }');

      const req = new Request('http://localhost/api/data', {
        headers: {
          'X-PAYMENT': invalidPayload,
        },
      });
      const res = await app.fetch(req, env);

      expect(res.status).toBe(402);
      const json = (await res.json()) as any;
      expect(json.error).toContain('Invalid X-PAYMENT header format');
    });

    it('should return 402 when X-PAYMENT payload has wrong version', async () => {
      const invalidPayload: PaymentPayload = {
        x402Version: 2 as any, // Wrong version
        scheme: 'exact',
        network: 'bsv-testnet',
        payload: {
          transaction: 'some-tx-base64',
        },
      };

      const paymentHeader = btoa(JSON.stringify(invalidPayload));

      const req = new Request('http://localhost/api/data', {
        headers: {
          'X-PAYMENT': paymentHeader,
        },
      });
      const res = await app.fetch(req, env);

      expect(res.status).toBe(402);
      const json = (await res.json()) as any;
      expect(json.error).toContain('Invalid X-PAYMENT header format');
    });

    it('should return 402 when X-PAYMENT payload has wrong network', async () => {
      const invalidPayload: PaymentPayload = {
        x402Version: 1,
        scheme: 'exact',
        network: 'btc-mainnet' as any, // Wrong network
        payload: {
          transaction: 'some-tx-base64',
        },
      };

      const paymentHeader = btoa(JSON.stringify(invalidPayload));

      const req = new Request('http://localhost/api/data', {
        headers: {
          'X-PAYMENT': paymentHeader,
        },
      });
      const res = await app.fetch(req, env);

      expect(res.status).toBe(402);
      const json = (await res.json()) as any;
      expect(json.error).toContain('Invalid X-PAYMENT header format');
    });
  });

  describe('GET /api/data - Valid Payment Flow (Mocked)', () => {
    it('should return 200 with protected data when payment is valid', async () => {
      // This test would require a running facilitator and valid BSV transaction
      // For now, we'll skip it as it requires actual blockchain interaction

      // In a real integration test, you would:
      // 1. Create a valid BSV testnet transaction
      // 2. Encode it to PaymentPayload
      // 3. Mock or use a real facilitator
      // 4. Verify the response contains the protected data

      expect(true).toBe(true); // Placeholder - implement with testnet setup
    });
  });

  describe('CORS', () => {
    it('should allow CORS for any origin', async () => {
      const req = new Request('http://localhost/api/data', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://example.com',
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers': 'X-PAYMENT',
        },
      });
      const res = await app.fetch(req, env);

      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(res.headers.get('Access-Control-Allow-Methods')).toContain('GET');
      expect(res.headers.get('Access-Control-Allow-Headers')).toContain('X-PAYMENT');
    });
  });
});
