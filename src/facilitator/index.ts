import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import { log } from './logger';
import { VerifyRequestSchema, SettleRequestSchema } from './types';
import { verifyTransaction } from './verify';
import { settleTransaction } from './settle';

// Type for Cloudflare Workers environment bindings
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Bindings {
  // Add environment bindings here as needed (e.g., KV namespaces, secrets)
}

const app = new Hono<{ Bindings: Bindings }>();

// ============================================
// Middleware
// ============================================

// CORS middleware - must be first
app.use(
  '*',
  cors({
    origin: '*', // Allow all origins for testnet demo
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'X-PAYMENT'],
  })
);

// Request logging middleware
app.use('*', async (c, next) => {
  const start = Date.now();
  const method = c.req.method;
  const path = c.req.path;

  log.request(method, path, {
    userAgent: c.req.header('user-agent'),
  });

  await next();

  const duration = Date.now() - start;
  log.response(method, path, c.res.status, duration);
});

// ============================================
// Routes
// ============================================

// Health check
app.get('/', (c) => {
  return c.json({
    status: 'ok',
    service: 'facilitador-bsv-x402',
    network: 'bsv-testnet',
  });
});

// GET /supported - Returns supported networks
app.get('/supported', (c) => {
  return c.json({
    networks: ['bsv-testnet'],
  });
});

// POST /verify - Verify BSV transaction without broadcast
app.post(
  '/verify',
  zValidator('json', VerifyRequestSchema, (result, c) => {
    if (!result.success) {
      log.warn('verify_validation_error', {
        errors: result.error.flatten().fieldErrors,
      });
      return c.json(
        {
          isValid: false,
          invalidReason: 'invalid_format',
        },
        400
      );
    }
    return undefined;
  }),
  async (c) => {
    const data = c.req.valid('json');

    const result = verifyTransaction(data.payload, data.paymentRequirements);

    return c.json(result);
  }
);

// POST /settle - Broadcast verified transaction to blockchain
app.post(
  '/settle',
  zValidator('json', SettleRequestSchema, (result, c) => {
    if (!result.success) {
      log.warn('settle_validation_error', {
        errors: result.error.flatten().fieldErrors,
      });
      return c.json(
        {
          success: false,
          errorReason: 'invalid_format',
          network: 'bsv-testnet',
        },
        400
      );
    }
    return undefined;
  }),
  async (c) => {
    const data = c.req.valid('json');

    const result = await settleTransaction(data.payload, data.paymentRequirements);

    return c.json(result);
  }
);

// ============================================
// Error Handling
// ============================================

// Handle HTTP exceptions (validation errors, etc.)
app.onError((err, c) => {
  if (err instanceof HTTPException) {
    log.warn('http_exception', {
      status: err.status,
      message: err.message,
    });
    return c.json(
      {
        error: err.message,
      },
      err.status
    );
  }

  // Handle Zod validation errors
  if (err.name === 'ZodError') {
    log.warn('validation_error', {
      error: err.message,
    });
    return c.json(
      {
        error: 'validation_failed',
        details: err.message,
      },
      400
    );
  }

  // Unexpected errors
  log.error('unexpected_error', {
    error: err.message,
    stack: err.stack,
  });

  return c.json(
    {
      error: 'Internal server error',
    },
    500
  );
});

// Handle 404 - Not Found
app.notFound((c) => {
  log.warn('not_found', {
    path: c.req.path,
    method: c.req.method,
  });
  return c.json(
    {
      error: 'Not found',
    },
    404
  );
});

export default app;
