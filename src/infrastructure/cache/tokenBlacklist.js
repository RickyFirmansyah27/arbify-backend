import { redisSetex, redisExists } from '../config/redis.js';

const PREFIX = 'blacklist:';

const inMemoryBlacklist = new Set();
const inMemoryValidTokens = new Map(); // token -> cacheExpiryTimestamp

// Periodic cleanup of valid tokens cache to prevent memory leaks
const cleanupInterval = process.env.NODE_ENV !== 'test' ? globalThis.setInterval(() => {
  const now = Date.now();
  for (const [token, expiry] of inMemoryValidTokens.entries()) {
    if (expiry <= now) {
      inMemoryValidTokens.delete(token);
    }
  }
}, 120 * 1000) : null;

if (cleanupInterval && typeof cleanupInterval.unref === 'function') {
  cleanupInterval.unref();
}

const redisKey = (token) => {
  return `${PREFIX}${token}`;
};

export const BlacklistToken = async (token, exp) => {
  if (!token) {
    return;
  }

  const ttl = Math.max(60, Math.floor((exp * 1000 - Date.now()) / 1000));
  
  // Remove from valid cache immediately on blacklist
  inMemoryValidTokens.delete(token);

  try {
    await redisSetex(redisKey(token), ttl, '1');
    return;
  } catch {
    // fallback to in-memory
  }

  inMemoryBlacklist.add(token);
  if (ttl > 0) {
    const timer = setTimeout(() => {
      inMemoryBlacklist.delete(token);
    }, ttl * 1000);
    timer.unref();
  }
};

export const IsTokenBlacklisted = async (token) => {
  if (!token) {
    return false;
  }

  if (inMemoryBlacklist.has(token)) {
    return true;
  }

  // Check if we verified this token is valid (not blacklisted) recently
  const now = Date.now();
  const validUntil = inMemoryValidTokens.get(token);
  if (validUntil && validUntil > now) {
    return false;
  }

  try {
    const exists = await redisExists(redisKey(token));
    if (exists) {
      inMemoryBlacklist.add(token);
      inMemoryValidTokens.delete(token);
      return true;
    }
    
    // Cache the "not blacklisted" state for 60 seconds
    inMemoryValidTokens.set(token, now + 60 * 1000);
  } catch {
    // fallback to in-memory check
  }

  return false;
};

export const getBlacklistSize = () => {
  return inMemoryBlacklist.size;
};
