import { binanceClient, bybitClient, gateioClient, withRetry } from '../infrastructure/config/axiosClient.js';
import { Logger } from '../infrastructure/logger/index.js';
import { coinConfig, COIN_KEYS } from '../infrastructure/config/coinConfig.js';
import { InsertTick } from './dbService.js';

const log = Logger.with('HistoricalSync');
// coinConfig & COIN_KEYS imported from shared config/coinConfig.js

const roundToHourISO = (isoOrMs) => {
  const d = new Date(isoOrMs);
  d.setMinutes(0, 0, 0);
  d.setMilliseconds(0);
  return d.toISOString();
};

// ─── Source fetchers ─────────────────────────────────────────────────────────
const FetchBinanceHistory = async (symbol, limit = 48) => {
  try {
    const response = await withRetry(
      () => {
        return binanceClient.get('/klines', {
          params: { symbol: symbol.toUpperCase(), interval: '1h', limit }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Binance history retrying for ${symbol} | ${error.message}`);
        }
      }
    );

    if (!Array.isArray(response.data)) {
      return [];
    }

    return response.data.map((k) => ({
      timestamp: new Date(k[0]).toISOString(),
      price: parseFloat(k[4]),
    }));
  } catch (error) {
    log.warn(`Failed to fetch Binance historical data for ${symbol} | ${error.message}`);
  }
  return [];
};
const FetchBybitHistory = async (symbol, limit = 48) => {
  try {
    const response = await withRetry(
      () => {
        return bybitClient.get('/market/kline', {
          params: { category: 'linear', symbol: symbol.toUpperCase(), interval: '60', limit }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Bybit history retrying for ${symbol} | ${error.message}`);
        }
      }
    );

    const list = response.data?.result?.list;
    if (!Array.isArray(list)) {
      return [];
    }

    return list.map((k) => ({
      timestamp: new Date(Number(k[0])).toISOString(),
      price: parseFloat(k[4]), // Close price
    }));
  } catch (error) {
    log.warn(`Failed to fetch Bybit historical data for ${symbol} | ${error.message}`);
  }
  return [];
};
const FetchGateioHistory = async (symbol, limit = 48) => {
  try {
    const response = await withRetry(
      () => {
        return gateioClient.get('/spot/candlesticks', {
          params: { currency_pair: symbol.toUpperCase(), limit, interval: '1h' }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Gate.io history retrying for ${symbol} | ${error.message}`);
        }
      }
    );

    if (!Array.isArray(response.data)) {
      return [];
    }

    return response.data.map((k) => ({
      timestamp: new Date(Number(k[0]) * 1000).toISOString(),
      price: parseFloat(k[2]), // Close price
    }));
  } catch (error) {
    log.warn(`Failed to fetch Gate.io historical data for ${symbol} | ${error.message}`);
  }
  return [];
};

// ─── Main aggregator ──────────────────────────────────────────────────────────

export const SyncHistoricalData = async () => {
  log.info('Starting historical data synchronization from all sources...');

  let totalSaved = 0;

  for (const coin of COIN_KEYS) {
    const cfg = coinConfig[coin];
    log.info(`Syncing history for ${coin.toUpperCase()}...`);

    const [binanceData, bybitData, gateioData] = await Promise.all([
      FetchBinanceHistory(cfg.binance, 48),
      FetchBybitHistory(cfg.bybit, 48),
      FetchGateioHistory(cfg.gateio, 48)
    ]);

     const merged = {};
    const sources = [
      { data: binanceData, name: 'binance' },
      { data: bybitData, name: 'bybit' },
      { data: gateioData, name: 'gateio' }
    ];

    sources.forEach(({ data, name }) => {
      data.forEach((d) => {
        const hr = roundToHourISO(d.timestamp);
        merged[hr] ??= {};
        merged[hr][name] = d.price;
      });
    });

    for (const [timestamp, prices] of Object.entries(merged)) {
      const activePrices = ['binance', 'bybit', 'gateio']
        .map((provider) => ({ provider, price: prices[provider] }))
        .filter((p) => typeof p.price === 'number' && !isNaN(p.price));

      if (activePrices.length === 0) {
        continue;
      }

      activePrices.sort((a, b) => a.price - b.price);
      const bestBuy = activePrices[0];
      const bestSell = activePrices[activePrices.length - 1];
      const spread = bestSell.price - bestBuy.price;
      const spreadPercentage = bestBuy.price > 0 ? (spread / bestBuy.price) * 100 : 0;

      const tick = {
        timestamp,
        symbol: coin + 'usdt',
        binance_price: prices.binance ?? null,
        bybit_price: prices.bybit ?? null,
        gateio_price: prices.gateio ?? null,
        best_buy_price: bestBuy.price,
        best_buy_provider: bestBuy.provider,
        best_sell_price: bestSell.price,
        best_sell_provider: bestSell.provider,
        spread,
        spread_percentage: spreadPercentage
      };

      try {
        await InsertTick(tick);
        totalSaved++;
      } catch (err) {
        log.warn(`Failed to insert historical tick for ${coin} at ${timestamp}: ${err.message}`);
      }
    }
  }

  log.info(`Historical data synchronization complete. Upserted ${totalSaved} records into database.`);
};

