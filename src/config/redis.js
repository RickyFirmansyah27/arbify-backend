import { Redis } from '@upstash/redis';
import { Logger } from '../helper/logger.js';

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

const estimateCmdCount = (operation) => {
  const counts = {
    cmd: { allowed: 500000, warnAt: 0.8 },
  };
  log.debug(`Redis command executed: ${operation}`);
};

const createKey = (suffix) => `${PREFIX}${suffix}`;

export const getRedis = () => {
  if (client) return client;

  if (!REDIS_URL && !REDIS_TOKEN) {
    log.warn('REDIS_URL/REDIS_TOKEN not configured — running without Redis');
    return null;
  }

  try {
    const url = REDIS_URL;
    const token = REDIS_TOKEN || (() => {
      const match = url.match(/rediss:\/\/default:([^@]+)@/);
      return match ? match[1] : '';
    })();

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
  if (!r) return null;
  try {
    estimateCmdCount('get');
    return await r.get(createKey(key));
  } catch (err) {
    log.error(`Redis get error (${key}): ${err.message}`);
    return null;
  }
};

export const redisSet = async (key, value, ttl = null) => {
  const r = getRedis();
  if (!r) return;
  try {
    estimateCmdCount('set');
    if (ttl) {
      await r.setex(createKey(key), ttl, value);
    } else {
      await r.set(createKey(key), value);
    }
  } catch (err) {
    log.error(`Redis set error (${key}): ${err.message}`);
  }
};

export const redisDel = async (key) => {
  const r = getRedis();
  if (!r) return;
  try {
    estimateCmdCount('del');
    await r.del(createKey(key));
  } catch (err) {
    log.error(`Redis del error (${key}): ${err.message}`);
  }
};

export const redisSadd = async (key, member) => {
  const r = getRedis();
  if (!r) return 0;
  try {
    estimateCmdCount('sadd');
    return await r.sadd(createKey(key), member);
  } catch (err) {
    log.error(`Redis sadd error (${key}): ${err.message}`);
    return 0;
  }
};

export const redisSismember = async (key, member) => {
  const r = getRedis();
  if (!r) return 0;
  try {
    estimateCmdCount('sismember');
    return await r.sismember(createKey(key), member);
  } catch (err) {
    log.error(`Redis sismember error (${key}): ${err.message}`);
    return 0;
  }
};

export const redisZadd = async (key, score, member) => {
  const r = getRedis();
  if (!r) return 0;
  try {
    estimateCmdCount('zadd');
    return await r.zadd(createKey(key), { score, member });
  } catch (err) {
    log.error(`Redis zadd error (${key}): ${err.message}`);
    return 0;
  }
};

export const redisZremrangebyscore = async (key, min, max) => {
  const r = getRedis();
  if (!r) return 0;
  try {
    estimateCmdCount('zremrangebyscore');
    return await r.zremrangebyscore(createKey(key), min, max);
  } catch (err) {
    log.error(`Redis zremrangebyscore error (${key}): ${err.message}`);
    return 0;
  }
};

export const redisZcount = async (key, min, max) => {
  const r = getRedis();
  if (!r) return 0;
  try {
    estimateCmdCount('zcount');
    return await r.zcount(createKey(key), min, max);
  } catch (err) {
    log.error(`Redis zcount error (${key}): ${err.message}`);
    return 0;
  }
};

export const redisExpire = async (key, ttl) => {
  const r = getRedis();
  if (!r) return 0;
  try {
    estimateCmdCount('expire');
    return await r.expire(createKey(key), ttl);
  } catch (err) {
    log.error(`Redis expire error (${key}): ${err.message}`);
    return 0;
  }
};

export const redisPing = async () => {
  const r = getRedis();
  if (!r) return false;
  try {
    await r.ping();
    return true;
  } catch {
    return false;
  }
};

export { KEY_TTL, PREFIX, estimateCmdCount };
