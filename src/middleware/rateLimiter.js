import { Logger } from '../helper/logger.js';

const log = Logger.with('RateLimiter');

// Separate stores per rate-limit tier to avoid cross-contamination
const ipRequestCounts = new Map();         // general (120 req/min)
const ipAuthRequestCounts = new Map();     // strict auth (5 req/min)

// Periodic cleanup task to prevent memory leaks from inactive IPs
globalThis.setInterval(() => {
  const now = Date.now();
  const windowMs = 60000;
  for (const store of [ipRequestCounts, ipAuthRequestCounts]) {
    for (const [ip, timestamps] of store.entries()) {
      const valid = timestamps.filter((t) => now - t < windowMs);
      if (valid.length === 0) {
        store.delete(ip);
      } else {
        store.set(ip, valid);
      }
    }
  }
}, 60000);

/**
 * Sliding-window rate limiter factory.
 * @param {number} maxRequests - Max allowed requests in window
 * @param {number} windowMs - Time window in milliseconds (default: 1 minute)
 * @param {Map} [store] - Optional dedicated store (defaults to general store)
 */
const createLimiter = (maxRequests, windowMs = 60000, store = ipRequestCounts) => {
  return async (c, next) => {
    const clientIp = c.req.header('x-forwarded-for') ||
                     c.req.header('x-real-ip') ||
                     '127.0.0.1';

    const now = Date.now();
    let timestamps = store.get(clientIp) || [];

    // Filter out timestamps outside the sliding window
    timestamps = timestamps.filter((t) => now - t < windowMs);

    if (timestamps.length >= maxRequests) {
      log.warn(`Rate limit exceeded for IP ${clientIp}: ${timestamps.length}/${maxRequests} req/${windowMs / 1000}s.`);
      return c.json(
        {
          success: false,
          statusCode: 429,
          message: 'Too many requests. Please slow down and try again in 1 minute.',
        },
        429
      );
    }

    timestamps.push(now);
    store.set(clientIp, timestamps);

    await next();
  };
};

/**
 * General API rate limiter — 120 requests per minute per IP.
 * @param {number} [maxRequests=120]
 * @param {number} [windowMs=60000]
 */
export const rateLimiter = (maxRequests = 120, windowMs = 60000) =>
  createLimiter(maxRequests, windowMs, ipRequestCounts);

/**
 * Strict auth rate limiter — 5 requests per minute per IP.
 * Apply to sensitive endpoints: /login, /register.
 * Protects against brute-force attacks.
 */
export const strictRateLimiter = () =>
  createLimiter(5, 60000, ipAuthRequestCounts);

