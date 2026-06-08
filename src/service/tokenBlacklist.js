import { getRedis, KEY_TTL } from '../config/redis.js';

const PREFIX = 'blacklist:';

const inMemoryBlacklist = new Set();

const redisKey = (token) => `${PREFIX}${token}`;

export const BlacklistToken = async (token, exp) => {
  if (!token) return;

  const r = getRedis();
  if (r) {
    try {
      const ttl = Math.max(60, (exp * 1000 - Date.now()) / 1000);
      await r.setex(redisKey(token), Math.floor(ttl), '1');
      return;
    } catch {
      // fallback to in-memory
    }
  }

  inMemoryBlacklist.add(token);
  const ttl = exp * 1000 - Date.now();
  if (ttl > 0) {
    setTimeout(() => inMemoryBlacklist.delete(token), ttl);
  }
};

export const IsTokenBlacklisted = async (token) => {
  if (!token) return false;

  if (inMemoryBlacklist.has(token)) return true;

  const r = getRedis();
  if (r) {
    try {
      const exists = await r.exists(redisKey(token));
      if (exists) {
        inMemoryBlacklist.add(token);
        return true;
      }
    } catch {
      // fallback to in-memory check
    }
  }

  return false;
};

export const getBlacklistSize = () => inMemoryBlacklist.size;
