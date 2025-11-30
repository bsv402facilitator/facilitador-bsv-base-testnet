/**
 * Structured logging utility for the facilitator
 * Outputs JSON-formatted logs for observability
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  service: string;
  [key: string]: unknown;
}

/**
 * Create a structured log entry
 */
function createLogEntry(
  level: LogLevel,
  message: string,
  data: Record<string, unknown> = {}
): LogEntry {
  return {
    timestamp: new Date().toISOString(),
    level,
    message,
    service: 'facilitador-bsv-x402',
    ...data,
  };
}

/**
 * Output log entry to console
 * In production, these would be captured by Cloudflare's logging
 * Console statements are intentional for structured logging
 */
/* eslint-disable no-console */
function output(entry: LogEntry): void {
  const json = JSON.stringify(entry);

  switch (entry.level) {
    case 'error':
      console.error(json);
      break;
    case 'warn':
      console.warn(json);
      break;
    case 'debug':
      console.debug(json);
      break;
    default:
      console.log(json);
  }
}
/* eslint-enable no-console */

/**
 * Logger instance with methods for each log level
 */
export const log = {
  debug(message: string, data?: Record<string, unknown>): void {
    output(createLogEntry('debug', message, data));
  },

  info(message: string, data?: Record<string, unknown>): void {
    output(createLogEntry('info', message, data));
  },

  warn(message: string, data?: Record<string, unknown>): void {
    output(createLogEntry('warn', message, data));
  },

  error(message: string, data?: Record<string, unknown>): void {
    output(createLogEntry('error', message, data));
  },

  /**
   * Log an HTTP request
   */
  request(method: string, path: string, data?: Record<string, unknown>): void {
    output(
      createLogEntry('info', 'http_request', {
        method,
        path,
        ...data,
      })
    );
  },

  /**
   * Log an HTTP response
   */
  response(
    method: string,
    path: string,
    status: number,
    durationMs: number,
    data?: Record<string, unknown>
  ): void {
    output(
      createLogEntry('info', 'http_response', {
        method,
        path,
        status,
        durationMs,
        ...data,
      })
    );
  },
};
