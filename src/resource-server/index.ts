import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type {
  PaymentRequirements,
  PaymentPayload,
  VerifyRequest,
  VerifyResponse,
  SettleRequest,
  SettleResponse,
} from '../facilitator/types';

/**
 * Resource Server Demo - X402 Payment Flow
 *
 * This is a demo resource server that implements the complete X402 payment flow.
 * It protects a GET /api/data endpoint and requires BSV testnet payment to access.
 */

// Environment bindings for Cloudflare Workers
type Bindings = {
  FACILITATOR_URL?: string; // URL of the facilitator service
  PAYOUT_ADDRESS?: string; // BSV testnet address to receive payments
  FACILITATOR?: Fetcher; // Service binding to facilitator (production)
};

const app = new Hono<{ Bindings: Bindings }>();

// CORS middleware - allow all origins for demo purposes
app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'X-PAYMENT'],
  })
);

/**
 * Generate payment requirements for a resource request
 *
 * @param resourceUrl - Full URL of the protected resource
 * @param payToAddress - BSV testnet address to receive payment
 * @param amountSatoshis - Amount required in satoshis (as string)
 * @param description - Optional description for the payment
 * @returns PaymentRequirements object conforming to X402 spec
 */
function generatePaymentRequirements(
  resourceUrl: string,
  payToAddress: string,
  amountSatoshis: string = '1000',
  description?: string
): PaymentRequirements {
  return {
    scheme: 'exact',
    network: 'bsv-testnet',
    maxAmountRequired: amountSatoshis,
    resource: resourceUrl,
    description: description || `Payment required to access ${resourceUrl}`,
    payTo: payToAddress,
    maxTimeoutSeconds: 300, // 5 minutes
  };
}

/**
 * Parse X-PAYMENT header from base64 encoded JSON
 *
 * @param headerValue - Base64 encoded PaymentPayload
 * @returns Parsed PaymentPayload or null if invalid
 */
function parsePaymentHeader(headerValue: string | undefined): PaymentPayload | null {
  if (!headerValue) {
    return null;
  }

  try {
    // Decode base64 to JSON string
    const jsonString = atob(headerValue);
    const payload = JSON.parse(jsonString) as PaymentPayload;

    // Basic validation
    if (
      payload.x402Version === 1 &&
      payload.scheme === 'exact' &&
      payload.network === 'bsv-testnet' &&
      payload.payload?.transaction
    ) {
      return payload;
    }

    return null;
  } catch (error) {
    console.error('Failed to parse X-PAYMENT header:', error);
    return null;
  }
}

/**
 * Call facilitator /verify endpoint to validate payment
 *
 * @param facilitatorUrl - Base URL of the facilitator service
 * @param payload - PaymentPayload from X-PAYMENT header
 * @param paymentRequirements - PaymentRequirements for this resource
 * @param facilitatorBinding - Optional service binding to facilitator
 * @returns VerifyResponse from facilitator
 */
async function verifyPayment(
  facilitatorUrl: string,
  payload: PaymentPayload,
  paymentRequirements: PaymentRequirements,
  facilitatorBinding?: Fetcher
): Promise<VerifyResponse> {
  const verifyRequest: VerifyRequest = {
    payload,
    paymentRequirements,
  };

  // Use service binding if available (production), otherwise use HTTP fetch (local dev)
  const response = facilitatorBinding
    ? await facilitatorBinding.fetch('http://facilitator/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(verifyRequest),
      })
    : await fetch(`${facilitatorUrl}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(verifyRequest),
      });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Facilitator verify failed: ${response.status} ${errorText}`);
  }

  return response.json() as Promise<VerifyResponse>;
}

/**
 * Call facilitator /settle endpoint to broadcast payment to blockchain
 *
 * @param facilitatorUrl - Base URL of the facilitator service
 * @param payload - PaymentPayload from X-PAYMENT header
 * @param paymentRequirements - PaymentRequirements for this resource
 * @param facilitatorBinding - Optional service binding to facilitator
 * @returns SettleResponse from facilitator
 */
async function settlePayment(
  facilitatorUrl: string,
  payload: PaymentPayload,
  paymentRequirements: PaymentRequirements,
  facilitatorBinding?: Fetcher
): Promise<SettleResponse> {
  const settleRequest: SettleRequest = {
    payload,
    paymentRequirements,
  };

  // Use service binding if available (production), otherwise use HTTP fetch (local dev)
  const response = facilitatorBinding
    ? await facilitatorBinding.fetch('http://facilitator/settle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(settleRequest),
      })
    : await fetch(`${facilitatorUrl}/settle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(settleRequest),
      });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Facilitator settle failed: ${response.status} ${errorText}`);
  }

  return response.json() as Promise<SettleResponse>;
}

// Health check endpoint
app.get('/', (c) => {
  return c.json({
    service: 'X402 Resource Server Demo',
    version: '1.0.0',
    endpoints: ['/api/data'],
  });
});

/**
 * Protected resource endpoint - requires X402 payment
 *
 * Flow:
 * 1. No X-PAYMENT header → Return 402 with PaymentRequirements
 * 2. X-PAYMENT present → Parse, verify, settle, return data
 * 3. Invalid payment → Return 402 with reason
 */
app.get('/api/data', async (c) => {
  const facilitatorUrl = c.env.FACILITATOR_URL || 'http://localhost:8787';
  const payoutAddress = c.env.PAYOUT_ADDRESS || 'mnLd5sVxHETdJqZJ6m3FepXGYPG8Z1WDWV'; // Default testnet address

  // Get X-PAYMENT header
  const paymentHeader = c.req.header('X-PAYMENT');

  // No payment provided - return 402 with requirements
  if (!paymentHeader) {
    const resourceUrl = new URL(c.req.url).toString();
    const requirements = generatePaymentRequirements(
      resourceUrl,
      payoutAddress,
      '1000',
      'Access to protected data endpoint'
    );

    return c.json(requirements, 402);
  }

  // Parse payment payload
  const payload = parsePaymentHeader(paymentHeader);
  if (!payload) {
    const resourceUrl = new URL(c.req.url).toString();
    const requirements = generatePaymentRequirements(
      resourceUrl,
      payoutAddress,
      '1000',
      'Access to protected data endpoint'
    );

    return c.json(
      {
        ...requirements,
        error: 'Invalid X-PAYMENT header format',
      },
      402
    );
  }

  // Generate payment requirements for verification
  const resourceUrl = new URL(c.req.url).toString();
  const paymentRequirements = generatePaymentRequirements(
    resourceUrl,
    payoutAddress,
    '1000',
    'Access to protected data endpoint'
  );

  try {
    console.log('Facilitator URL:', facilitatorUrl);
    console.log('Has service binding:', !!c.env.FACILITATOR);

    // Step 1: Verify payment
    const verifyResult = await verifyPayment(
      facilitatorUrl,
      payload,
      paymentRequirements,
      c.env.FACILITATOR
    );

    if (!verifyResult.isValid) {
      return c.json(
        {
          ...paymentRequirements,
          error: `Payment verification failed: ${verifyResult.invalidReason}`,
        },
        402
      );
    }

    // Step 2: Settle payment (broadcast to blockchain)
    const settleResult = await settlePayment(
      facilitatorUrl,
      payload,
      paymentRequirements,
      c.env.FACILITATOR
    );

    if (!settleResult.success) {
      return c.json(
        {
          ...paymentRequirements,
          error: `Payment settlement failed: ${settleResult.errorReason}`,
        },
        402
      );
    }

    // Payment successful - return protected data
    return c.json({
      message: 'Payment successful! Here is your protected data.',
      data: {
        timestamp: new Date().toISOString(),
        content: 'This is protected content accessible only with valid BSV payment',
        funFact: 'Bitcoin SV can handle over 50,000 transactions per second!',
      },
      payment: {
        txid: settleResult.transaction,
        payer: settleResult.payer,
        network: settleResult.network,
        amount: paymentRequirements.maxAmountRequired,
      },
    });
  } catch (error) {
    console.error('Payment processing error:', error);
    return c.json(
      {
        ...paymentRequirements,
        error: 'Payment processing failed. Please try again.',
      },
      500
    );
  }
});

// Error handling
app.onError((err, c) => {
  console.error('Error:', err);
  return c.json({ error: 'Internal server error' }, 500);
});

export default app;
