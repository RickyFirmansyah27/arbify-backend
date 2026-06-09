import { config } from '../infrastructure/config/globalConfig.js';

const store = new Map();

// Active cleanup of expired cache items to prevent memory leaks (runs every 60 seconds)
const cleanupInterval = globalThis.setInterval(() => {
  const now = Date.now();
  for (const [key, value] of store.entries()) {
    if (now - value.time >= value.ttl) {
      store.delete(key);
    }
  }
}, 60000);

if (cleanupInterval && typeof cleanupInterval.unref === 'function') {
  cleanupInterval.unref();
}

export const cacheMiddleware = (ttlMs = config.cache.ttlMs) => {
  return async (c, next) => {
    const key = c.req.url;
    const cached = store.get(key);

    if (cached) {
      const isExpired = Date.now() - cached.time >= cached.ttl;
      if (!isExpired) {
        return c.json(cached.data);
      }
      // Delete if expired to free memory early
      store.delete(key);
    }

    await next();

    try {
      const body = await c.res.clone().json();
      store.set(key, { data: body, time: Date.now(), ttl: ttlMs });
    } catch {
      // Non-JSON response — skip caching
    }
  };
};
