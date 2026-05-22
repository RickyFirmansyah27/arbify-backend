import { binanceClient, coincapClient, coingeckoClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';
import { InsertTick } from './dbService.js';
import { config } from '../config/globalConfig.js';

const log = Logger.with('HistoricalSync');

const coinConfig = {
  btc: { binance: 'BTCUSDT', coincap: 'bitcoin', coingecko: 'bitcoin' },
  eth: { binance: 'ETHUSDT', coincap: 'ethereum', coingecko: 'ethereum' },
  sol: { binance: 'SOLUSDT', coincap: 'solana', coingecko: 'solana' },
};

const COIN_KEYS = Object.keys(coinConfig);

const roundToHourISO = (isoOrMs) => {
  const d = new Date(isoOrMs);
  d.setMinutes(0, 0, 0);
  d.setMilliseconds(0);
  return d.toISOString();
};

// ─── Source fetchers ─────────────────────────────────────────────────────────

/**
 * Fetch historical hourly kline data from Binance for a symbol.
 * Returns [{ timestamp, price }] or [] on failure.
 */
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
      price: parseFloat(k[4]), // Close price
    }));
  } catch (error) {
    log.warn(`Failed to fetch Binance historical data for ${symbol} | ${error.message}`);
  }
  return [];
};

/**
 * Fetch historical hourly data from CoinCap for a slug.
 * Returns [{ timestamp, price }] or [] on failure.
 */
const FetchCoinCapHistory = async (slug, start, end) => {
  if (!config.coincap.apiKey) {
    log.warn('CoinCap API key not configured — skipping historical fetch');
    return [];
  }

  try {
    const response = await withRetry(
      () => {
        return coincapClient.get(`/assets/${slug}/history`, {
          params: { interval: 'h1', start, end }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`CoinCap history retrying for ${slug} | ${error.message}`);
        }
      }
    );

    const assetHistory = response.data?.data;
    if (!Array.isArray(assetHistory)) {
      return [];
    }

    return assetHistory.map((item) => ({
      timestamp: new Date(item.time).toISOString(),
      price: parseFloat(item.priceUsd)
    }));
  } catch (error) {
    log.warn(`Failed to fetch CoinCap historical data for ${slug} | ${error.message}`);
  }
  return [];
};

/**
 * Fetch historical hourly data from CoinGecko for a slug.
 * Returns [{ timestamp, price }] or [] on failure.
 */
const FetchCoinGeckoHistory = async (slug, days = 2) => {
  try {
    const response = await withRetry(
      () => {
        return coingeckoClient.get(`/coins/${slug}/market_chart`, {
          params: { vs_currency: 'usd', days, interval: 'hourly' }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1500,
        onRetry: (error) => {
          log.debug(`CoinGecko history retrying for ${slug} | ${error.message}`);
        }
      }
    );

    const prices = response.data?.prices;
    if (!Array.isArray(prices)) {
      return [];
    }

    return prices.map((p) => ({
      timestamp: new Date(p[0]).toISOString(),
      price: p[1]
    }));
  } catch (error) {
    log.warn(`Failed to fetch CoinGecko historical data for ${slug} | ${error.message}`);
  }
  return [];
};

// ─── Main aggregator ──────────────────────────────────────────────────────────

export const SyncHistoricalData = async () => {
  log.info('Starting historical data synchronization from all sources...');

  const end = Date.now();
  const start = end - 48 * 60 * 60 * 1000; // 48 hours ago
  let totalSaved = 0;

  for (const coin of COIN_KEYS) {
    const cfg = coinConfig[coin];
    log.info(`Syncing history for ${coin.toUpperCase()}...`);

    // Fetch from all three sources in parallel
    const [binanceData, coincapData, coingeckoData] = await Promise.all([
      FetchBinanceHistory(cfg.binance, 48),
      FetchCoinCapHistory(cfg.coincap, start, end),
      FetchCoinGeckoHistory(cfg.coingecko, 2)
    ]);

    // Merge by hourly timestamp
    const merged = {};

    binanceData.forEach((d) => {
      const hr = roundToHourISO(d.timestamp);
      merged[hr] ??= {};
      merged[hr].binance = d.price;
    });

    coincapData.forEach((d) => {
      const hr = roundToHourISO(d.timestamp);
      merged[hr] ??= {};
      merged[hr].coincap = d.price;
    });

    coingeckoData.forEach((d) => {
      const hr = roundToHourISO(d.timestamp);
      merged[hr] ??= {};
      merged[hr].coingecko = d.price;
    });

    // Calculate best deal and save to DB
    for (const [timestamp, prices] of Object.entries(merged)) {
      const activePrices = [];

      if (typeof prices.binance === 'number' && !isNaN(prices.binance)) {
        activePrices.push({ provider: 'binance', price: prices.binance });
      }
      if (typeof prices.coincap === 'number' && !isNaN(prices.coincap)) {
        activePrices.push({ provider: 'coincap', price: prices.coincap });
      }
      if (typeof prices.coingecko === 'number' && !isNaN(prices.coingecko)) {
        activePrices.push({ provider: 'coingecko', price: prices.coingecko });
      }

      if (activePrices.length === 0) {
        continue;
      }

      // Find min and max prices across the active sources
      let bestBuy = activePrices[0];
      let bestSell = activePrices[0];

      activePrices.forEach((p) => {
        if (p.price < bestBuy.price) {
          bestBuy = p;
        }
        if (p.price > bestSell.price) {
          bestSell = p;
        }
      });

      const spread = bestSell.price - bestBuy.price;
      const spreadPercentage = bestBuy.price > 0 ? (spread / bestBuy.price) * 100 : 0;

      const tick = {
        timestamp,
        symbol: coin + 'usdt', // e.g., 'btcusdt'
        binance_price: prices.binance ?? null,
        coincap_price: prices.coincap ?? null,
        coingecko_price: prices.coingecko ?? null,
        best_buy_price: bestBuy.price,
        best_buy_provider: bestBuy.provider,
        best_sell_price: bestSell.price,
        best_sell_provider: bestSell.provider,
        spread,
        spread_percentage: spreadPercentage
      };

      try {
        InsertTick(tick);
        totalSaved++;
      } catch (err) {
        log.warn(`Failed to insert historical tick for ${coin} at ${timestamp}: ${err.message}`);
      }
    }
  }

  log.info(`Historical data synchronization complete. Upserted ${totalSaved} records into database.`);
};
