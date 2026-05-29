import 'dotenv/config';
import { cors } from "hono/cors";
import { createFactory } from "hono/factory";
import { serve } from '@hono/node-server';
import { httpLogger } from './middleware/httpLogger.js';
import { ErrorHandler } from './middleware/errorHandler.js';
import { BaseResponse } from './helper/baseResponse.js';
import { router } from './routes/index.js';
import { Logger } from './helper/logger.js';
import { checkDbHealth, DeleteOlderTicks, InsertTick, RunMigration } from './service/dbService.js';
import { StartPricePoller, GetCachedMarketData, GetCachedUSDIDR } from './service/aggregatorService.js';
import { InitBinanceWebSocket, CloseBinanceWebSocket } from './service/binanceService.js';
import { InitBybitWebSocket, CloseBybitWebSocket } from './service/bybitService.js';
import { SyncHistoricalData } from './service/historicalService.js';
import { StartSpreadScanner } from './service/scannerService.js';
import { StartTelegramBotPoller, StopTelegramBotPoller } from './service/telegramService.js';
import { InitLiquidationWebSocket, CloseLiquidationWebSocket } from './service/liquidationService.js';
import { verifySmtpConnection } from './service/emailService.js';

const log = Logger.with('Arbify');
const PORT = process.env.PORT || 8080;
const factory = createFactory();
const app = factory.createApp();

// ─── Security Startup Checks ───────────────────────────────────────────────────
if (!process.env.JWT_SECRET) {
  log.warn('⚠️  [SECURITY] JWT_SECRET env var is NOT set! Using insecure hardcoded fallback.');
  log.warn('⚠️  [SECURITY] Set JWT_SECRET in your .env or Fly.io secrets before going live!');
}
if (!process.env.ALLOW_ORIGIN) {
  log.warn('⚠️  [SECURITY] ALLOW_ORIGIN is not set — CORS is open to all origins (*).');
  log.warn('⚠️  [SECURITY] Set ALLOW_ORIGIN to your frontend URL before going live!');
}
if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
  log.warn('⚠️  [EMAIL] SMTP_USER or SMTP_PASS not set — email verification will not work!');
  log.warn('⚠️  [EMAIL] Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS in .env');
}

app.use('*', cors({
  origin: (origin, c) => {
    const allowOrigin = process.env.ALLOW_ORIGIN || c.env?.ALLOW_ORIGIN || '*';
    if (allowOrigin === '*') return '*';
    const allowedOrigins = allowOrigin.split(',').map((o) => o.trim());
    if (origin && allowedOrigins.includes(origin)) {
      return origin;
    }
    return allowedOrigins[0]; // fallback to the first listed origin
  }
}));
app.use("*", httpLogger);
app.route('/api', router);
app.onError(ErrorHandler);
app.notFound((c) => BaseResponse(c, 'Not Found', 'notFound'));

const dbConnected = await checkDbHealth();
if (!dbConnected) {
  log.error('⚠️ [DATABASE] Database connection failed on startup!');
  log.error('⚠️ [DATABASE] Ensure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are correctly configured.');
  log.error('⚠️ [DATABASE] The server will start, but database-dependent features will be offline.');
} else {
  log.info('Database connection successful');
  
  // ─── Safe migration: add local price columns if they don't exist ──────────────
  try {
    await RunMigration();
    log.info('Database migration check complete');
  } catch (err) {
    log.error(`⚠️ [MIGRATION] Migration failed on startup: ${err.message}`);
  }
}

StartPricePoller();
InitBinanceWebSocket();
InitBybitWebSocket();
StartTelegramBotPoller();
InitLiquidationWebSocket();

// Verify SMTP connectivity on startup (non-blocking)
verifySmtpConnection();

// Start the spread matrix scanner (reads from memory — no HTTP cost)
globalThis.setTimeout(() => {
  StartSpreadScanner();
}, 5000); // slight delay so initial price poll can complete first

globalThis.setTimeout(() => {
  log.info('Starting delayed historical data sync in background...');
  SyncHistoricalData().catch((err) => {
    log.error(`Startup historical sync failed: ${err.message}`);
  });
}, 10000);

const historicalSyncIntervalId = globalThis.setInterval(() => {
  SyncHistoricalData().catch((err) => {
    log.error(`Periodic historical sync failed: ${err.message}`);
  });
}, 3600000); // sync historical data every 1 hour to optimize Turso writes and API rate limits

const ledgerCleanupIntervalId = globalThis.setInterval(() => {
  DeleteOlderTicks().catch((err) => {
    log.error(`Periodic ledger ticks cleanup failed: ${err.message}`);
  });
}, 3600000); // Purge old price_ticks (older than 48 hours) every 1 hour to prevent DB bloat

// ─── Snapshot Scheduler: persist prices every 2 minutes for heatmap density ─
// Covers only 20 primary coins to balance DB writes vs heatmap data quality.
// 20 coins × 30 snapshots/hour = 600 writes/hour — well within Turso 10M/month.
// At 2-min intervals: ~30 ticks per heatmap cell per week → meaningful visualization.
const SNAPSHOT_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes

// 20 primary coins for heatmap — covers 95%+ of trading volume on IDR exchanges
const SNAPSHOT_COINS = new Set([
  'btcusdt', 'ethusdt', 'solusdt', 'xrpusdt', 'adausdt',
  'dogeusdt', 'shibusdt', 'avaxusdt', 'dotusdt', 'linkusdt',
  'trxusdt', 'ltcusdt', 'nearusdt', 'bchusdt', 'uniusdt',
  'arbusdt', 'opusdt', 'wldusdt', 'suiusdt', 'bnbusdt'
]);

const runPriceSnapshot = async () => {
  try {
    const market = GetCachedMarketData();
    const usdIdrRate = GetCachedUSDIDR();
    if (!market) return; // cache not ready yet

    const now = new Date().toISOString();
    const entries = Object.entries(market);
    let saved = 0;

    for (const [symbolKey, d] of entries) {
      // Only snapshot the 20 primary coins for heatmap data density
      if (!SNAPSHOT_COINS.has(symbolKey)) continue;

      const data = /** @type {any} */ (d);
      const binancePrice = data?.binance ?? null;
      if (!binancePrice) continue; // skip if no reference price

      // ── Build list of all available provider prices in USD ────────────────
      const providers = [
        { name: 'binance',    price: binancePrice },
        { name: 'bybit',      price: data.bybit ?? null },
        { name: 'gateio',     price: data.gateio ?? null },
        // Local prices arrive in their native currency; convert to USD for comparison
        { name: 'tokocrypto', price: data.tokocrypto_raw ?? null },           // USDT
        { name: 'indodax',    price: data.indodax_raw ? data.indodax_raw / usdIdrRate : null }, // IDR → USD
        { name: 'reku',       price: data.reku_raw    ? data.reku_raw    / usdIdrRate : null }, // IDR → USD
        { name: 'pintu',      price: data.pintu_raw   ? data.pintu_raw   / usdIdrRate : null }, // IDR → USD
      ].filter(p => {
        if (p.price === null || p.price <= 0) return false;
        // Validate against global reference price (binancePrice)
        if (p.name !== 'binance' && binancePrice > 0) {
          const deviation = Math.abs((p.price - binancePrice) / binancePrice);
          if (deviation > 0.05) {
            log.warn(`[SNAPSHOT ANOMALY FILTER] Filtered out ${p.name} for ${symbolKey}: price $${p.price.toFixed(4)} vs benchmark Binance $${binancePrice.toFixed(4)} (deviation: ${(deviation * 100).toFixed(2)}%)`);
            return false;
          }
        }
        return true;
      });

      if (providers.length < 2) continue;

      const prices = providers.map(p => p.price);
      const minP = Math.min(...prices);
      const maxP = Math.max(...prices);
      const bestBuy  = providers.find(p => p.price === minP);
      const bestSell = providers.find(p => p.price === maxP);
      const spread = maxP - minP;
      const spreadPct = minP > 0 ? (spread / minP) * 100 : 0;

      try {
        await InsertTick({
          timestamp:          now,
          symbol:             symbolKey,
          binance_price:      data.binance ?? null,
          bybit_price:        data.bybit ?? null,
          gateio_price:       data.gateio ?? null,
          tokocrypto_price:   providers.find(p => p.name === 'tokocrypto') ? (data.tokocrypto_raw ?? null) : null,
          indodax_price:      providers.find(p => p.name === 'indodax')    ? (data.indodax_raw ?? null) : null,
          reku_price:         providers.find(p => p.name === 'reku')       ? (data.reku_raw ?? null) : null,
          pintu_price:        providers.find(p => p.name === 'pintu')      ? (data.pintu_raw ?? null) : null,
          best_buy_price:     bestBuy.price,
          best_buy_provider:  bestBuy.name,
          best_sell_price:    bestSell.price,
          best_sell_provider: bestSell.name,
          spread,
          spread_percentage:  spreadPct,
        });
        saved++;
      } catch { /* duplicate timestamp is fine — OR REPLACE handles it */ }
    }

    if (saved > 0) {
      log.info(`Price snapshot saved: ${saved} symbols to price_ticks (heatmap data)`);
    }
  } catch (err) {
    const e = /** @type {any} */ (err);
    log.error(`Price snapshot scheduler error: ${e.message}`);
  }
};

// First snapshot after 30s (let price poller warm up), then every 2 minutes
globalThis.setTimeout(runPriceSnapshot, 30000);
const snapshotIntervalId = globalThis.setInterval(runPriceSnapshot, SNAPSHOT_INTERVAL_MS);
log.info(`Price snapshot scheduler started — saving every ${SNAPSHOT_INTERVAL_MS / 60000} minutes (20 primary coins)`);

// ─── Graceful shutdown (Fly.io sends SIGTERM before stopping the machine) ─────
const shutdown = (signal) => {
  log.info(`${signal} received — shutting down gracefully...`);
  clearInterval(historicalSyncIntervalId);
  clearInterval(ledgerCleanupIntervalId);
  clearInterval(snapshotIntervalId);
  CloseBinanceWebSocket();
  CloseBybitWebSocket();
  StopTelegramBotPoller();
  CloseLiquidationWebSocket();
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

serve({
  fetch: app.fetch,
  port: Number(PORT),
  hostname: '0.0.0.0',
}, (info) => {
  log.info(`Server is running on http://localhost:${info.port}`);
});

export default app;
