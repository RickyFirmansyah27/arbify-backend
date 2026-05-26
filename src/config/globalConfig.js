import 'dotenv/config';

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[\r\n]/g, '');
};

export const config = {
  db: {
    url: cleanEnvVar(process.env.TURSO_DATABASE_URL),
    authToken: cleanEnvVar(process.env.TURSO_AUTH_TOKEN),
    ledgerCleanupIntervalMs: Number(process.env.DB_LEDGER_CLEANUP_INTERVAL_MS) || 3_600_000,
    historicalCleanupIntervalMs: Number(process.env.DB_HISTORICAL_CLEANUP_INTERVAL_MS) || 86_400_000,
    historyWindowSeconds: Number(process.env.DB_HISTORY_WINDOW_SECONDS) || 300,
  },
  cache: {
    ttlMs: Number(process.env.CACHE_TTL_MS) || 30000,
  },
  ws: {
    binanceUrl: cleanEnvVar(process.env.BINANCE_WS_URL || 'wss://stream.binance.com:9443/stream'),
    bybitUrl: cleanEnvVar(process.env.BYBIT_WS_URL || 'wss://stream.bybit.com/v5/public/linear'),
  }
};
