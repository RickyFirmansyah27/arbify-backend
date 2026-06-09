import { DeleteOlderTicks, InsertTick } from './dbService.js';
import { StartPricePoller, GetCachedMarketData, GetCachedUSDIDR } from './aggregatorService.js';
import { InitBinanceWebSocket, CloseBinanceWebSocket } from './binanceService.js';
import { InitBybitWebSocket, CloseBybitWebSocket } from './bybitService.js';
import { SyncHistoricalData } from './historicalService.js';
import { StartSpreadScanner } from './scannerService.js';
import { StartTelegramBotPoller, StopTelegramBotPoller } from './telegramService.js';
import { InitLiquidationWebSocket, CloseLiquidationWebSocket } from './liquidationService.js';
import { verifySmtpConnection } from './emailService.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('SchedulerService');

// ─── Scheduler Constants ───────────────────────────────────────────────────────
const SNAPSHOT_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes

// 20 primary coins for heatmap — covers 95%+ of trading volume on IDR exchanges
const SNAPSHOT_COINS = new Set([
  'btcusdt', 'ethusdt', 'solusdt', 'xrpusdt', 'adausdt',
  'dogeusdt', 'shibusdt', 'avaxusdt', 'dotusdt', 'linkusdt',
  'trxusdt', 'ltcusdt', 'nearusdt', 'bchusdt', 'uniusdt',
  'arbusdt', 'opusdt', 'wldusdt', 'suiusdt', 'bnbusdt'
]);

let historicalSyncIntervalId = null;
let ledgerCleanupIntervalId = null;
let snapshotIntervalId = null;

/**
 * Persist prices every 2 minutes for heatmap density.
 * Balance DB writes vs heatmap quality.
 */
const runPriceSnapshot = async () => {
  try {
    const market = GetCachedMarketData();
    const usdIdrRate = GetCachedUSDIDR();
    if (!market) {
      return;
    }

    const now = new Date().toISOString();
    const entries = Object.entries(market);
    let saved = 0;

    for (const [symbolKey, d] of entries) {
      if (!SNAPSHOT_COINS.has(symbolKey)) {
        continue;
      }

      const data = d;
      const binancePrice = data?.binance ?? null;
      if (!binancePrice) {
        continue;
      }

      // Build list of all available provider prices in USD
      const providers = [
        { name: 'binance',    price: binancePrice },
        { name: 'bybit',      price: data.bybit ?? null },
        { name: 'gateio',     price: data.gateio ?? null },
        { name: 'tokocrypto', price: data.tokocrypto_raw ?? null },
        { name: 'indodax',    price: data.indodax_raw ? data.indodax_raw / usdIdrRate : null },
        { name: 'reku',       price: data.reku_raw    ? data.reku_raw    / usdIdrRate : null },
        { name: 'pintu',      price: data.pintu_raw   ? data.pintu_raw   / usdIdrRate : null },
      ].filter((p) => {
        if (p.price === null || p.price <= 0) {
          return false;
        }
        if (p.name !== 'binance' && binancePrice > 0) {
          const deviation = Math.abs((p.price - binancePrice) / binancePrice);
          if (deviation > 0.30) {
            log.warn(`[SNAPSHOT ANOMALY FILTER] Filtered out ${p.name} for ${symbolKey}: price $${p.price.toFixed(4)} vs benchmark Binance $${binancePrice.toFixed(4)} (deviation: ${(deviation * 100).toFixed(2)}%)`);
            return false;
          }
        }
        return true;
      });

      if (providers.length < 2) {
        continue;
      }

      const prices = providers.map((p) => p.price);
      const minP = Math.min(...prices);
      const maxP = Math.max(...prices);
      const bestBuy  = providers.find((p) => p.price === minP);
      const bestSell = providers.find((p) => p.price === maxP);
      const spread = maxP - minP;
      const spreadPct = minP > 0 ? (spread / minP) * 100 : 0;

      try {
        await InsertTick({
          timestamp:          now,
          symbol:             symbolKey,
          binance_price:      data.binance ?? null,
          bybit_price:        data.bybit ?? null,
          gateio_price:       data.gateio ?? null,
          tokocrypto_price:   providers.find((p) => p.name === 'tokocrypto') ? (data.tokocrypto_raw ?? null) : null,
          indodax_price:      providers.find((p) => p.name === 'indodax')    ? (data.indodax_raw ?? null) : null,
          reku_price:         providers.find((p) => p.name === 'reku')       ? (data.reku_raw ?? null) : null,
          pintu_price:        providers.find((p) => p.name === 'pintu')      ? (data.pintu_raw ?? null) : null,
          best_buy_price:     bestBuy.price,
          best_buy_provider:  bestBuy.name,
          best_sell_price:    bestSell.price,
          best_sell_provider: bestSell.name,
          spread,
          spread_percentage:  spreadPct,
        });
        saved++;
      } catch (err) {
        // duplicate timestamp is handled by OR REPLACE in dbQueries
      }
    }

    if (saved > 0) {
      log.info(`Price snapshot saved: ${saved} symbols to price_ticks (heatmap data)`);
    }
  } catch (err) {
    const e = err;
    log.error(`Price snapshot scheduler error: ${e.message}`);
  }
};

/**
 * Start all background schedulers and intervals.
 */
export const startAllSchedulers = () => {
  log.info('Initializing background schedulers...');

  // Start pricing websockets & REST pollers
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

  // Delayed historical sync (first run after 10s) - DISABLED to save Turso writes
  /*
  globalThis.setTimeout(() => {
    log.info('Starting delayed historical data sync in background...');
    SyncHistoricalData().catch((err) => {
      log.error(`Startup historical sync failed: ${err.message}`);
    });
  }, 10000);
  */

  // Sync historical data every 6 hours - DISABLED to save Turso writes
  /*
  historicalSyncIntervalId = globalThis.setInterval(() => {
    SyncHistoricalData().catch((err) => {
      log.error(`Periodic historical sync failed: ${err.message}`);
    });
  }, 21600000);
  */

  // Purge old price_ticks (older than 48 hours) every 1 hour to prevent DB bloat
  ledgerCleanupIntervalId = globalThis.setInterval(() => {
    DeleteOlderTicks().catch((err) => {
      log.error(`Periodic ledger ticks cleanup failed: ${err.message}`);
    });
  }, 3600000);

  // Heatmap snapshot intervals: warm up after 30s, then run every 2 minutes
  globalThis.setTimeout(runPriceSnapshot, 30000);
  snapshotIntervalId = globalThis.setInterval(runPriceSnapshot, SNAPSHOT_INTERVAL_MS);

  log.info(`Price snapshot scheduler started — saving every ${SNAPSHOT_INTERVAL_MS / 60000} minutes (20 primary coins)`);
};

/**
 * Shut down all websocket connections, poller triggers, and cleanup intervals.
 */
export const stopAllSchedulers = async (signal) => {
  log.info(`${signal} received — shutting down background schedulers gracefully...`);

  if (historicalSyncIntervalId) {
    globalThis.clearInterval(historicalSyncIntervalId);
  }
  if (ledgerCleanupIntervalId) {
    globalThis.clearInterval(ledgerCleanupIntervalId);
  }
  if (snapshotIntervalId) {
    globalThis.clearInterval(snapshotIntervalId);
  }

  CloseBinanceWebSocket();
  CloseBybitWebSocket();
  StopTelegramBotPoller();
  CloseLiquidationWebSocket();

  log.info('Graceful shutdown of schedulers complete.');
};
