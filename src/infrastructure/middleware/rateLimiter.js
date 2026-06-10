import { Logger } from '../logger/index.js';
import { getRedis } from '../config/redis.js';
import { config } from '../config/globalConfig.js';

const log = Logger.with('RateLimiter');

const inMemoryStores = {
  general: new Map(),
  auth: new Map(),
};

const cleanupInterval = process.env.NODE_ENV !== 'test' ? globalThis.setInterval(() => {
  const now = Date.now();
  const generalWindow = config.rateLimit.general.windowMs;
  const authWindow = config.rateLimit.auth.windowMs;

  for (const [storeName, store] of [['general', inMemoryStores.general], ['auth', inMemoryStores.auth]]) {
    const windowMs = storeName === 'general' ? generalWindow : authWindow;
    for (const [ip, timestamps] of store.entries()) {
      const valid = timestamps.filter((t) => now - t < windowMs);
      if (valid.length === 0) {
        store.delete(ip);
        continue;
      }
      store.set(ip, valid);
    }
  }
}, Math.min(config.rateLimit.general.windowMs, config.rateLimit.auth.windowMs)) : null;
if (cleanupInterval && typeof cleanupInterval.unref === 'function') {
  cleanupInterval.unref();
}

const redisKey = (prefix, ip) => `ratelimit:${prefix}:${ip}`;

// Lua script — atomic rate limiter, 1 Redis command vs 4 with multi()
const RATE_LIMIT_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local maxRequests = tonumber(ARGV[3])
local minScore = now - windowMs
redis.call('ZREMRANGEBYSCORE', key, 0, minScore)
redis.call('ZADD', key, now, now)
local count = redis.call('ZCARD', key)
redis.call('EXPIRE', key, math.ceil(windowMs / 1000))
return count
`;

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
  if (!r) {
    return null;
  }

  const key = redisKey(prefix, ip);
  const now = Date.now();

  try {
    const count = await r.eval(
      RATE_LIMIT_LUA,
      [key],
      [String(now), String(windowMs), String(maxRequests)]
    );
    if (typeof count === 'number' && count > maxRequests) {
      return false;
    }
    return true;
  } catch (err) {
    log.error(`Redis rate limit error: ${err.message}`);
    return null;
  }
};

const createLimiter = (maxRequests, windowMs, storeName = 'general') => {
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

const createInMemoryLimiter = (maxRequests, windowMs, storeName = 'general') => {
  const store = inMemoryStores[storeName];

  return async (c, next) => {
    if (process.env.NODE_ENV === 'test') {
      return await next();
    }

    const clientIp = c.req.header('x-forwarded-for') ||
                     c.req.header('x-real-ip') ||
                     '127.0.0.1';

    const allowed = checkInMemory(store, clientIp, maxRequests, windowMs);
    if (!allowed) {
      log.warn(`Rate limit exceeded for IP ${clientIp} (in-memory): ${maxRequests} req/${windowMs / 1000}s.`);
      return c.json(
        {
          success: false,
          statusCode: 429,
          message: 'Too many requests. Please slow down and try again in 1 minute.',
        },
        429
      );
    }

    await next();
  };
};

export const rateLimiter = (
  maxRequests = config.rateLimit.general.maxRequests,
  windowMs = config.rateLimit.general.windowMs
) => createLimiter(maxRequests, windowMs, 'general');

export const inMemoryRateLimiter = (
  maxRequests = config.rateLimit.general.maxRequests,
  windowMs = config.rateLimit.general.windowMs
) => createInMemoryLimiter(maxRequests, windowMs, 'general');

export const strictRateLimiter = () =>
  createLimiter(config.rateLimit.auth.maxRequests, config.rateLimit.auth.windowMs, 'auth');
