import { redisSetex, redisExists } from '../config/redis.js';

const PREFIX = 'blacklist:';

const inMemoryBlacklist = new Set();

const redisKey = (token) => `${PREFIX}${token}`;

export const BlacklistToken = async (token, exp) => {
  if (!token) return;

  const ttl = Math.max(60, Math.floor((exp * 1000 - Date.now()) / 1000));
  try {
    await redisSetex(redisKey(token), ttl, '1');
    return;
  } catch {
    // fallback to in-memory
  }

  inMemoryBlacklist.add(token);
  if (ttl > 0) {
    setTimeout(() => inMemoryBlacklist.delete(token), ttl * 1000);
  }
};

export const IsTokenBlacklisted = async (token) => {
  if (!token) return false;

  if (inMemoryBlacklist.has(token)) return true;

  try {
    const exists = await redisExists(redisKey(token));
    if (exists) {
      inMemoryBlacklist.add(token);
      return true;
    }
  } catch {
    // fallback to in-memory check
  }

  return false;
};

export const getBlacklistSize = () => inMemoryBlacklist.size;
