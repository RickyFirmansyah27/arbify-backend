import 'dotenv/config';

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[\r\n]/g, '');
};

export const config = {
  db: {
    path: cleanEnvVar(process.env.DB_PATH) || 'crypto.db',
    // Ledger (price_ticks) cleanup: default every 1 hour.
    // SyncHistoricalData writes every 15 min, so hourly cleanup is more than enough.
    ledgerCleanupIntervalMs: Number(process.env.DB_LEDGER_CLEANUP_INTERVAL_MS) || 3_600_000,
    // Historical klines cleanup: default every 24 hours.
    // SyncHistoricalKlines only runs at startup, daily cleanup is sufficient.
    historicalCleanupIntervalMs: Number(process.env.DB_HISTORICAL_CLEANUP_INTERVAL_MS) || 86_400_000,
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
