import 'dotenv/config';

export const config = {
  db: {
    path: process.env.DB_PATH || 'crypto.db',
    cleanupIntervalMs: Number(process.env.DB_CLEANUP_INTERVAL_MS) || 15000,
    historyWindowSeconds: Number(process.env.DB_HISTORY_WINDOW_SECONDS) || 300,
  },
  cache: {
    ttlMs: Number(process.env.CACHE_TTL_MS) || 30000,
  },
  coincap: {
    apiKey: process.env.COINCAP_API_KEY || '',
  },
  coingecko: {
    apiKey: process.env.COINGECKO_API_KEY || '',
  }
};
