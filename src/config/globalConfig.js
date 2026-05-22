import 'dotenv/config';

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[\r\n]/g, '');
};

export const config = {
  db: {
    path: cleanEnvVar(process.env.DB_PATH) || 'crypto.db',
    realtimeCleanupIntervalMs: Number(process.env.DB_REALTIME_CLEANUP_INTERVAL_MS) || 7200000, // 2 jam sekali
    ledgerCleanupIntervalMs: Number(process.env.DB_LEDGER_CLEANUP_INTERVAL_MS) || 172800000, // 2 hari sekali
    historicalCleanupIntervalMs: Number(process.env.DB_HISTORICAL_CLEANUP_INTERVAL_MS) || 5184000000, // 2 bulan sekali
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
