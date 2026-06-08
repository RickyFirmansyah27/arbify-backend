import { Logger } from '../helper/logger.js';
import { getRedis } from '../config/redis.js';

const log = Logger.with('RateLimiter');

const inMemoryStores = {
  general: new Map(),
  auth: new Map(),
};

const cleanupInterval = globalThis.setInterval(() => {
  const now = Date.now();
  const windowMs = 60000;
  for (const store of [inMemoryStores.general, inMemoryStores.auth]) {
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
if (cleanupInterval && typeof cleanupInterval.unref === 'function') {
  cleanupInterval.unref();
}

const redisKey = (prefix, ip) => `ratelimit:${prefix}:${ip}`;

const checkInMemory = (store, ip, maxRequests, windowMs) => {
  const now = Date.now();
  let timestamps = store.get(ip) || [];
  timestamps = timestamps.filter((t) => now - t < windowMs);

  if (timestamps.length >= maxRequests) {
    return false;
  }

  timestamps.push(now);
  store.set(ip, timestamps);
  return true;
};

const checkRedis = async (prefix, ip, maxRequests, windowMs) => {
  const r = getRedis();
  if (!r) return null;

  const key = redisKey(prefix, ip);
  const now = Date.now();
  const windowSec = Math.ceil(windowMs / 1000);
  const minScore = now - windowMs;

  try {
    const multi = r.multi();
    multi.zremrangebyscore(key, 0, minScore);
    multi.zadd(key, { score: now, member: String(now) });
    multi.zcard(key);
    multi.expire(key, windowSec);
    const results = await multi.exec();

    const count = results[2] || 0;
    if (typeof count === 'number' && count > maxRequests) {
      return false;
    }
    return true;
  } catch (err) {
    log.error(`Redis rate limit error: ${err.message}`);
    return null;
  }
};

const createLimiter = (maxRequests, windowMs = 60000, storeName = 'general') => {
  const store = inMemoryStores[storeName];

  return async (c, next) => {
    if (process.env.NODE_ENV === 'test') {
      return await next();
    }

    const clientIp = c.req.header('x-forwarded-for') ||
                     c.req.header('x-real-ip') ||
                     '127.0.0.1';

    const redisResult = await checkRedis(storeName, clientIp, maxRequests, windowMs);

    if (redisResult === false) {
      log.warn(`Rate limit exceeded for IP ${clientIp}: ${maxRequests} req/${windowMs / 1000}s.`);
      return c.json(
        {
          success: false,
          statusCode: 429,
          message: 'Too many requests. Please slow down and try again in 1 minute.',
        },
        429
      );
    }

    if (redisResult === null) {
      const allowed = checkInMemory(store, clientIp, maxRequests, windowMs);
      if (!allowed) {
        log.warn(`Rate limit exceeded for IP ${clientIp} (in-memory fallback): ${maxRequests} req/${windowMs / 1000}s.`);
        return c.json(
          {
            success: false,
            statusCode: 429,
            message: 'Too many requests. Please slow down and try again in 1 minute.',
          },
          429
        );
      }
    }

    await next();
  };
};

export const rateLimiter = (maxRequests = 120, windowMs = 60000) =>
  createLimiter(maxRequests, windowMs, 'general');

export const strictRateLimiter = () =>
  createLimiter(5, 60000, 'auth');
