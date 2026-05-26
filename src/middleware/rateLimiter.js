import { Logger } from '../helper/logger.js';

const log = Logger.with('RateLimiter');

// Store to track timestamps of requests for each client IP
const ipRequestCounts = new Map();

// Periodic cleanup task to prevent memory leaks from inactive IPs
globalThis.setInterval(() => {
  const now = Date.now();
  const windowMs = 60000;
  for (const [ip, timestamps] of ipRequestCounts.entries()) {
    const valid = timestamps.filter((t) => now - t < windowMs);
    if (valid.length === 0) {
      ipRequestCounts.delete(ip);
    } else {
      ipRequestCounts.set(ip, valid);
    }
  }
}, 60000);

/**
 * Hono Middleware for sliding window IP rate limiting.
 * @param {number} maxRequests - Max allowed requests in window
 * @param {number} windowMs - Time window in milliseconds (default: 1 minute)
 */
export const rateLimiter = (maxRequests = 120, windowMs = 60000) => {
  return async (c, next) => {
    const clientIp = c.req.header('x-forwarded-for') ||
                     c.req.header('x-real-ip') ||
                     '127.0.0.1';

    const now = Date.now();
    let timestamps = ipRequestCounts.get(clientIp) || [];

    // Filter out timestamps that are outside the sliding window
    timestamps = timestamps.filter((t) => now - t < windowMs);

    if (timestamps.length >= maxRequests) {
      log.warn(`Rate limit exceeded for IP ${clientIp}: ${timestamps.length}/${maxRequests} requests.`);
      return c.json(
        {
          success: false,
          statusCode: 429,
          message: 'Too many requests. Please slow down and try again in 1 minute.',
        },
        429
      );
    }

    // Record the current request timestamp
    timestamps.push(now);
    ipRequestCounts.set(clientIp, timestamps);

    await next();
  };
};
