import 'dotenv/config';

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[\r\n]/g, '');
};

export const config = {
  db: {
    path: cleanEnvVar(process.env.DB_PATH) || 'crypto.db',
    cleanupIntervalMs: Number(process.env.DB_CLEANUP_INTERVAL_MS) || 15000,
    historyWindowSeconds: Number(process.env.DB_HISTORY_WINDOW_SECONDS) || 300,
  },
  cache: {
    ttlMs: Number(process.env.CACHE_TTL_MS) || 30000,
  },
  coincap: {
    apiKey: cleanEnvVar(process.env.COINCAP_API_KEY) || '',
  },
  coingecko: {
    apiKey: cleanEnvVar(process.env.COINGECKO_API_KEY) || '',
  }
};
