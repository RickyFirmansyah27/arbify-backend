import { DeleteOlderTicks, InsertTicksBatch } from '../database/dbService.js';
import { StartPricePoller, GetCachedMarketData, GetCachedUSDIDR } from '../services/aggregatorService.js';
import { InitBinanceWebSocket, CloseBinanceWebSocket } from '../services/binanceService.js';
import { InitBybitWebSocket, CloseBybitWebSocket } from '../services/bybitService.js';
import { StartSpreadScanner } from '../../core/usecases/scanner/scannerService.js';
import { TelegramGateway } from '../../adapters/gateways/TelegramGateway.js';
import { InitLiquidationWebSocket, CloseLiquidationWebSocket } from '../../adapters/gateways/LiquidationGateway.js';
import { EmailGateway } from '../../adapters/gateways/EmailGateway.js';
import { Logger } from '../logger/index.js';
import { appEventBus } from '../events/AppEventBus.js';

const log = Logger.with('SchedulerService');

const SNAPSHOT_INTERVAL_MS = 10 * 60 * 1000;

const SNAPSHOT_COINS = new Set([
  'btcusdt', 'ethusdt', 'solusdt', 'xrpusdt', 'adausdt',
  'dogeusdt', 'shibusdt', 'avaxusdt', 'dotusdt', 'linkusdt',
  'trxusdt', 'ltcusdt', 'nearusdt', 'bchusdt', 'uniusdt',
  'arbusdt', 'opusdt', 'wldusdt', 'suiusdt', 'bnbusdt'
]);

let historicalSyncIntervalId = null;
let ledgerCleanupIntervalId = null;
let snapshotIntervalId = null;

const runPriceSnapshot = async () => {
  try {
    const market = GetCachedMarketData();
    const usdIdrRate = GetCachedUSDIDR();
    if (!market) {
      return;
    }

    const now = new Date().toISOString();
    const entries = Object.entries(market);
    const batch = [];

    for (const [symbolKey, d] of entries) {
      if (!SNAPSHOT_COINS.has(symbolKey)) {
        continue;
      }

      const data = d;
      const binancePrice = data?.binance ?? null;
      if (!binancePrice) {
        continue;
      }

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

      batch.push({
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
    }

    if (batch.length > 0) {
      await InsertTicksBatch(batch);
      log.info(`Price snapshot saved: ${batch.length} symbols to price_ticks (heatmap data)`);
    }
  } catch (err) {
    const e = err;
    log.error(`Price snapshot scheduler error: ${e.message}`);
  }
};

export const startAllSchedulers = () => {
  log.info('Initializing background schedulers...');

  StartPricePoller();
  InitBinanceWebSocket();
  InitBybitWebSocket();
  TelegramGateway.startTelegramBotPoller();
  InitLiquidationWebSocket();

  EmailGateway.verifySmtpConnection();

  globalThis.setTimeout(() => {
    StartSpreadScanner();
  }, 5000);

  appEventBus.startOpportunitiesBroadcast();
  appEventBus.startWhaleAlertsBroadcast();

  ledgerCleanupIntervalId = globalThis.setInterval(() => {
    DeleteOlderTicks().catch((err) => {
      log.error(`Periodic ledger ticks cleanup failed: ${err.message}`);
    });
  }, 3600000);

  globalThis.setTimeout(runPriceSnapshot, 30000);
  snapshotIntervalId = globalThis.setInterval(runPriceSnapshot, SNAPSHOT_INTERVAL_MS);

  log.info(`Price snapshot scheduler started — saving every ${SNAPSHOT_INTERVAL_MS / 60000} minutes (20 primary coins)`);
};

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

  appEventBus.destroy();

  CloseBinanceWebSocket();
  CloseBybitWebSocket();
  TelegramGateway.stopTelegramBotPoller();
  CloseLiquidationWebSocket();

  log.info('Graceful shutdown of schedulers complete.');
};
