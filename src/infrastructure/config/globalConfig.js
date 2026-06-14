import 'dotenv/config';

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') {
    return '';
  }
  return val.trim().replace(/[\r\n]/g, '');
};

export const config = {
  proxyUrl: cleanEnvVar(process.env.PROXY_URL),
  db: {
    url: cleanEnvVar(process.env.TURSO_DATABASE_URL),
    authToken: cleanEnvVar(process.env.TURSO_AUTH_TOKEN),
  },
  cache: {
    ttlMs: Number(process.env.CACHE_TTL_MS) || 30000,
    rateTtlMs: 600000,
    analyticsTtlMs: 300000,
    historyTtlMs: 60000,
    statsTtlMs: 30000,
    leaderboardTtlMs: 5000,
    feesTtlMs: 86400000,
    ledgerTtlMs: 15000,
  },
  redis: {
    url: process.env.REDIS_URL || '',
    token: process.env.REDIS_TOKEN || '',
    monthlyLimit: 500000,
    warnThreshold: 0.8,
  },
  rateLimit: {
    general: {
      maxRequests: 120,
      windowMs: 60000,
    },
    auth: {
      maxRequests: 5,
      windowMs: 60000,
    }
  },
  ws: {
    binanceUrl: cleanEnvVar(process.env.BINANCE_WS_URL || 'wss://stream.binance.com:9443/stream'),
    bybitUrl: cleanEnvVar(process.env.BYBIT_WS_URL || 'wss://stream.bybit.com/v5/public/linear'),
  }
};
