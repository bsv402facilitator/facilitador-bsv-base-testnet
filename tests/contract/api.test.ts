import { describe, it, expect } from 'vitest';
import app from '../../src/facilitator/index';

/**
 * Contract Tests: Verify API endpoints conform to OpenAPI specification
 *
 * These tests validate:
 * - Response structure matches OpenAPI schema
 * - Required fields are present
 * - Field types are correct
 * - Status codes match specification
 */

describe('Contract Tests - OpenAPI Compliance', () => {
  describe('GET /supported', () => {
    it('should return structure matching SupportedResponse schema', async () => {
      const res = await app.request('/supported');

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/json');

      const body = await res.json();

      // Validate schema structure
      expect(body).toHaveProperty('networks');
      expect(Array.isArray(body.networks)).toBe(true);
      expect(body.networks.length).toBeGreaterThan(0);
      expect(typeof body.networks[0]).toBe('string');
    });

    it('should include bsv-testnet in supported networks', async () => {
      const res = await app.request('/supported');
      const body = await res.json();

      expect(body.networks).toContain('bsv-testnet');
    });
  });

  describe('POST /verify', () => {
    it('should return 400 for invalid request body (missing required fields)', async () => {
      const res = await app.request('/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      expect(res.status).toBe(400);

      const body = await res.json();
      // Validation errors return VerifyResponse format with isValid: false
      expect(body).toHaveProperty('isValid');
      expect(body.isValid).toBe(false);
      expect(body).toHaveProperty('invalidReason');
      expect(body.invalidReason).toBe('invalid_format');
    });

    it('should return 400 for invalid PaymentPayload schema', async () => {
      const invalidPayload = {
        payload: {
          x402Version: 2, // Invalid version
          scheme: 'exact',
          network: 'bsv-testnet',
          payload: { transaction: 'base64data' },
        },
        paymentRequirements: {
          scheme: 'exact',
          network: 'bsv-testnet',
          maxAmountRequired: '1000',
          resource: 'https://example.com/data',
          payTo: 'mzzU86QdkgRqhknJydb9PacNGMY7XePhDR',
          maxTimeoutSeconds: 300,
        },
      };

      const res = await app.request('/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invalidPayload),
      });

      expect(res.status).toBe(400);

      const body = await res.json();
      // Validation errors return VerifyResponse format with isValid: false
      expect(body).toHaveProperty('isValid');
      expect(body.isValid).toBe(false);
      expect(body).toHaveProperty('invalidReason');
      expect(body.invalidReason).toBe('invalid_format');
    });

    it('should return 200 with VerifyResponse structure for valid request', async () => {
      // Create a simple valid transaction for testing structure
      const validRequest = {
        payload: {
          x402Version: 1,
          scheme: 'exact',
          network: 'bsv-testnet',
          payload: {
            transaction: Buffer.from(
              '010000000100000000000000000000000000000000000000000000000000000000000000000000000000ffffffff0100000000000000001976a914abcd1234abcd1234abcd1234abcd1234abcd123488ac00000000',
              'hex'
            ).toString('base64'),
          },
        },
        paymentRequirements: {
          scheme: 'exact',
          network: 'bsv-testnet',
          maxAmountRequired: '1000',
          resource: 'https://example.com/data',
          payTo: 'mzzU86QdkgRqhknJydb9PacNGMY7XePhDR',
          maxTimeoutSeconds: 300,
        },
      };

      const res = await app.request('/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validRequest),
      });

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/json');

      const body = await res.json();

      // Validate VerifyResponse schema
      expect(body).toHaveProperty('isValid');
      expect(typeof body.isValid).toBe('boolean');

      // If invalid, should have invalidReason
      if (!body.isValid) {
        expect(body).toHaveProperty('invalidReason');
        expect(typeof body.invalidReason).toBe('string');
      }

      // If valid, should have payer
      if (body.isValid) {
        expect(body).toHaveProperty('payer');
        expect(typeof body.payer).toBe('string');
      }
    });

    it('should validate PaymentRequirements schema constraints', async () => {
      const invalidRequirements = {
        payload: {
          x402Version: 1,
          scheme: 'exact',
          network: 'bsv-testnet',
          payload: { transaction: 'dGVzdA==' },
        },
        paymentRequirements: {
          scheme: 'exact',
          network: 'bsv-testnet',
          maxAmountRequired: '-100', // Invalid: negative amount
          resource: 'not-a-url', // Invalid: not a URL
          payTo: 'short', // Invalid: too short for BSV address
          maxTimeoutSeconds: 0, // Invalid: must be positive
        },
      };

      const res = await app.request('/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invalidRequirements),
      });

      expect(res.status).toBe(400);
    });
  });

  describe('POST /settle', () => {
    it('should return 400 for invalid request body', async () => {
      const res = await app.request('/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      expect(res.status).toBe(400);

      const body = await res.json();
      // Validation errors return SettleResponse format with success: false
      expect(body).toHaveProperty('success');
      expect(body.success).toBe(false);
      expect(body).toHaveProperty('errorReason');
      expect(body.errorReason).toBe('invalid_format');
      expect(body).toHaveProperty('network');
      expect(body.network).toBe('bsv-testnet');
    });

    it('should return 200 with SettleResponse structure', async () => {
      const settleRequest = {
        payload: {
          x402Version: 1,
          scheme: 'exact',
          network: 'bsv-testnet',
          payload: {
            transaction: Buffer.from(
              '010000000100000000000000000000000000000000000000000000000000000000000000000000000000ffffffff0100000000000000001976a914abcd1234abcd1234abcd1234abcd1234abcd123488ac00000000',
              'hex'
            ).toString('base64'),
          },
        },
        paymentRequirements: {
          scheme: 'exact',
          network: 'bsv-testnet',
          maxAmountRequired: '1000',
          resource: 'https://example.com/data',
          payTo: 'mzzU86QdkgRqhknJydb9PacNGMY7XePhDR',
          maxTimeoutSeconds: 300,
        },
      };

      const res = await app.request('/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settleRequest),
      });

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/json');

      const body = await res.json();

      // Validate SettleResponse schema
      expect(body).toHaveProperty('success');
      expect(typeof body.success).toBe('boolean');

      expect(body).toHaveProperty('network');
      expect(body.network).toBe('bsv-testnet');

      // If unsuccessful, should have errorReason
      if (!body.success) {
        expect(body).toHaveProperty('errorReason');
        expect(typeof body.errorReason).toBe('string');
      }

      // If successful, should have transaction (txid) and payer
      if (body.success) {
        expect(body).toHaveProperty('transaction');
        expect(typeof body.transaction).toBe('string');
        expect(body).toHaveProperty('payer');
        expect(typeof body.payer).toBe('string');
      }
    });

    it('should validate network enum constraint', async () => {
      const invalidNetwork = {
        payload: {
          x402Version: 1,
          scheme: 'exact',
          network: 'bitcoin-mainnet', // Invalid network
          payload: { transaction: 'dGVzdA==' },
        },
        paymentRequirements: {
          scheme: 'exact',
          network: 'bitcoin-mainnet', // Invalid network
          maxAmountRequired: '1000',
          resource: 'https://example.com/data',
          payTo: 'mzzU86QdkgRqhknJydb9PacNGMY7XePhDR',
          maxTimeoutSeconds: 300,
        },
      };

      const res = await app.request('/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invalidNetwork),
      });

      expect(res.status).toBe(400);
    });
  });

  describe('CORS Headers', () => {
    it('should include CORS headers in responses', async () => {
      const res = await app.request('/supported');

      expect(res.headers.has('access-control-allow-origin')).toBe(true);
    });

    it('should handle OPTIONS preflight requests', async () => {
      const res = await app.request('/verify', {
        method: 'OPTIONS',
      });

      expect(res.status).toBe(204);
      expect(res.headers.has('access-control-allow-methods')).toBe(true);
    });
  });

  describe('Content-Type Validation', () => {
    it('should return 400 for non-JSON content type on POST /verify', async () => {
      const res = await app.request('/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: 'not json',
      });

      expect(res.status).toBe(400);
    });

    it('should return 400 for non-JSON content type on POST /settle', async () => {
      const res = await app.request('/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: 'not json',
      });

      expect(res.status).toBe(400);
    });
  });
});
