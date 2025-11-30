import { z } from 'zod';

// ============================================
// Zod Schemas
// ============================================

/**
 * Payment requirements schema - defines what the resource server requires
 */
export const PaymentRequirementsSchema = z.object({
  scheme: z.literal('exact'),
  network: z.literal('bsv-testnet'),
  maxAmountRequired: z.string().regex(/^\d+$/, 'Must be numeric string (satoshis)'),
  resource: z.string().url(),
  description: z.string().optional(),
  payTo: z.string().min(25).max(35), // BSV address length
  maxTimeoutSeconds: z.number().positive(),
});

/**
 * Payment payload schema - transaction sent by client
 */
export const PaymentPayloadSchema = z.object({
  x402Version: z.literal(1),
  scheme: z.literal('exact'),
  network: z.literal('bsv-testnet'),
  payload: z.object({
    transaction: z.string().min(1, 'Transaction is required'),
  }),
});

/**
 * Verify request schema - POST /verify body
 */
export const VerifyRequestSchema = z.object({
  payload: PaymentPayloadSchema,
  paymentRequirements: PaymentRequirementsSchema,
});

/**
 * Settle request schema - POST /settle body
 */
export const SettleRequestSchema = z.object({
  payload: PaymentPayloadSchema,
  paymentRequirements: PaymentRequirementsSchema,
});

/**
 * Verify response schema
 */
export const VerifyResponseSchema = z.object({
  isValid: z.boolean(),
  invalidReason: z.string().optional(),
  payer: z.string().optional(),
});

/**
 * Settle response schema
 */
export const SettleResponseSchema = z.object({
  success: z.boolean(),
  errorReason: z.string().optional(),
  transaction: z.string().optional(),
  payer: z.string().optional(),
  network: z.literal('bsv-testnet'),
});

/**
 * Supported networks response schema
 */
export const SupportedNetworksResponseSchema = z.object({
  networks: z.array(z.string()),
});

// ============================================
// TypeScript Types (inferred from schemas)
// ============================================

export type PaymentRequirements = z.infer<typeof PaymentRequirementsSchema>;
export type PaymentPayload = z.infer<typeof PaymentPayloadSchema>;
export type VerifyRequest = z.infer<typeof VerifyRequestSchema>;
export type SettleRequest = z.infer<typeof SettleRequestSchema>;
export type VerifyResponse = z.infer<typeof VerifyResponseSchema>;
export type SettleResponse = z.infer<typeof SettleResponseSchema>;
export type SupportedNetworksResponse = z.infer<typeof SupportedNetworksResponseSchema>;

// ============================================
// Error Codes
// ============================================

/**
 * Verify error codes per X402 spec
 */
export const VerifyErrorCodes = {
  INVALID_FORMAT: 'invalid_format',
  INVALID_AMOUNT: 'invalid_amount',
  INVALID_ADDRESS: 'invalid_address',
} as const;

/**
 * Settle error codes per X402 spec
 */
export const SettleErrorCodes = {
  BROADCAST_FAILED: 'broadcast_failed',
  ALREADY_BROADCAST: 'already_broadcast',
  NETWORK_ERROR: 'network_error',
} as const;

export type VerifyErrorCode = (typeof VerifyErrorCodes)[keyof typeof VerifyErrorCodes];
export type SettleErrorCode = (typeof SettleErrorCodes)[keyof typeof SettleErrorCodes];
