import { Redis } from '@upstash/redis';
import { Logger } from '../logger/index.js';
import { config } from './globalConfig.js';

const log = Logger.with('Redis');

const REDIS_URL = process.env.REDIS_URL || '';
const REDIS_TOKEN = process.env.REDIS_TOKEN || '';

let client = null;

const PREFIX = 'arbify:';
const KEY_TTL = {
  BLACKLIST: 86400,
  RATE_LIMIT: 120,
  EXCHANGE_RATE: 3600,
  FEES: 86400,
};

const MONTHLY_LIMIT = config.redis.monthlyLimit;
const WARN_THRESHOLD = config.redis.warnThreshold;
const cmdCounts = {};
let warned = false;

const estimateCmdCount = (operation) => {
  cmdCounts[operation] = (cmdCounts[operation] || 0) + 1;
  const total = Object.values(cmdCounts).reduce((a, b) => {
    return a + b;
  }, 0);
  if (total > MONTHLY_LIMIT * WARN_THRESHOLD && !warned) {
    warned = true;
    log.warn(`Redis command usage at ${Math.round(total / MONTHLY_LIMIT * 100)}% of monthly limit (${MONTHLY_LIMIT}). Approaching free tier cap.`);
  }
};

export const getCmdCounts = () => {
  return { ...cmdCounts };
};

export const getTotalCmdCount = () => {
  return Object.values(cmdCounts).reduce((a, b) => {
    return a + b;
  }, 0);
};

const createKey = (suffix) => {
  return `${PREFIX}${suffix}`;
};

const normalizeUpstashUrl = (rawUrl) => {
  if (!rawUrl) {
    return { url: '', token: '' };
  }

  // Already HTTPS — use as-is
  if (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) {
    return { url: rawUrl, token: REDIS_TOKEN };
  }

  // Parse rediss://default:TOKEN@HOST:PORT
  const match = rawUrl.match(/rediss:\/\/default:([^@]+)@([^:]+?)(?::\d+)?$/);
  if (match) {
    return {
      url: `https://${match[2]}`,
      token: match[1],
    };
  }

  return { url: rawUrl, token: '' };
};

export const getRedis = () => {
  if (client) {
    return client;
  }

  if (!REDIS_URL && !REDIS_TOKEN) {
    log.warn('REDIS_URL/REDIS_TOKEN not configured — running without Redis');
    return null;
  }

  try {
    const { url, token } = normalizeUpstashUrl(REDIS_URL);
    if (!url) {
      log.warn('Failed to parse REDIS_URL — Redis disabled');
      return null;
    }

    client = new Redis({ url, token });
    log.info('Redis client initialized');
    return client;
  } catch (err) {
    log.error(`Failed to initialize Redis: ${err.message}`);
    return null;
  }
};

export const redisGet = async (key) => {
  const r = getRedis();
  if (!r) {
    return null;
  }
  try {
    estimateCmdCount('get');
    return await r.get(createKey(key));
  } catch (err) {
    log.error(`Redis get error (${key}): ${err.message}`);
    throw err;
  }
};

export const redisSetex = async (key, ttl, value) => {
  const r = getRedis();
  if (!r) {
    throw new Error('Redis client not available');
  }
  try {
    estimateCmdCount('setex');
    await r.setex(createKey(key), ttl, value);
  } catch (err) {
    log.error(`Redis setex error (${key}): ${err.message}`);
    throw err;
  }
};

export const redisDel = async (key) => {
  const r = getRedis();
  if (!r) {
    throw new Error('Redis client not available');
  }
  try {
    estimateCmdCount('del');
    await r.del(createKey(key));
  } catch (err) {
    log.error(`Redis del error (${key}): ${err.message}`);
    throw err;
  }
};

export const redisExists = async (key) => {
  const r = getRedis();
  if (!r) {
    return 0;
  }
  try {
    estimateCmdCount('exists');
    return await r.exists(createKey(key));
  } catch (err) {
    log.error(`Redis exists error (${key}): ${err.message}`);
    throw err;
  }
};

export const redisMulti = () => {
  const r = getRedis();
  if (!r) {
    return null;
  }
  estimateCmdCount('multi');
  return r.multi();
};

export const redisPing = async () => {
  const r = getRedis();
  if (!r) {
    return false;
  }
  try {
    await r.ping();
    return true;
  } catch {
    return false;
  }
};

export { KEY_TTL, PREFIX, estimateCmdCount };
