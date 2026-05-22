import { config } from '../config/globalConfig.js';

const store = new Map();

/**
 * In-memory HTTP cache middleware for Hono.
 *
 * Caches the full JSON response body for a given route.
 * On cache hit, the response is returned immediately without reaching the controller.
 * On cache miss or expired TTL, the response is cached after the handler completes.
 *
 * @param {number} [ttlMs=config.cache.ttlMs] - Cache time-to-live in milliseconds.
 * @returns {import('hono').MiddlewareHandler}
 */
export const cacheMiddleware = (ttlMs = config.cache.ttlMs) => {
  return async (c, next) => {
    const key = c.req.url;
    const cached = store.get(key);
    const isValid = cached && Date.now() - cached.time < ttlMs;

    if (isValid) {
      return c.json(cached.data);
    }

    await next();

    try {
      const body = await c.res.clone().json();
      store.set(key, { data: body, time: Date.now() });
    } catch {
      // Non-JSON response — skip caching
    }
  };
};
