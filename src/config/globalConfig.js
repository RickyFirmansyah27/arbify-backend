import 'dotenv/config';

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[\r\n]/g, '');
};

export const config = {
  db: {
    url: cleanEnvVar(process.env.TURSO_DATABASE_URL),
    authToken: cleanEnvVar(process.env.TURSO_AUTH_TOKEN),
  },
  cache: {
    ttlMs: Number(process.env.CACHE_TTL_MS) || 30000,
  },
  redis: {
    url: process.env.REDIS_URL || '',
    token: process.env.REDIS_TOKEN || '',
  },
  ws: {
    binanceUrl: cleanEnvVar(process.env.BINANCE_WS_URL || 'wss://stream.binance.com:9443/stream'),
    bybitUrl: cleanEnvVar(process.env.BYBIT_WS_URL || 'wss://stream.bybit.com/v5/public/linear'),
  }
};
