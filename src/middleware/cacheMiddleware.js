import { config } from '../config/globalConfig.js';

const store = new Map();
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
