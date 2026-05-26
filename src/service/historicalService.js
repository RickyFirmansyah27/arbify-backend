import { binanceClient, coincapClient, coingeckoClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';
import { InsertTick, InsertHistoricalKline, CountHistoricalKlines } from './dbService.js';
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

    const [binanceData, coincapData, coingeckoData] = await Promise.all([
      FetchBinanceHistory(cfg.binance, 48),
      FetchCoinCapHistory(cfg.coincap, start, end),
      FetchCoinGeckoHistory(cfg.coingecko, 2)
    ]);

    const merged = {};
    const sources = [
      { data: binanceData, name: 'binance' },
      { data: coincapData, name: 'coincap' },
      { data: coingeckoData, name: 'coingecko' }
    ];

    sources.forEach(({ data, name }) => {
      data.forEach((d) => {
        const hr = roundToHourISO(d.timestamp);
        merged[hr] ??= {};
        merged[hr][name] = d.price;
      });
    });

    for (const [timestamp, prices] of Object.entries(merged)) {
      const activePrices = ['binance', 'coincap', 'coingecko']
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
        await InsertTick(tick);
        totalSaved++;
      } catch (err) {
        log.warn(`Failed to insert historical tick for ${coin} at ${timestamp}: ${err.message}`);
      }
    }
  }

  log.info(`Historical data synchronization complete. Upserted ${totalSaved} records into database.`);
};

export const SyncHistoricalKlines = async () => {
  log.info('Checking 30-day historical klines...');

  for (const coin of COIN_KEYS) {
    const cfg = coinConfig[coin];
    const binanceSymbol = cfg.binance; // e.g. BTCUSDT
    const currentCount = await CountHistoricalKlines(binanceSymbol);

    log.info(`Symbol ${binanceSymbol} has ${currentCount} historical klines in DB.`);

    if (Number(currentCount) >= 700) {
      log.info(`Historical klines for ${binanceSymbol} are already populated. Skipping sync.`);
      continue;
    }

    log.info(`Syncing 30 days of historical 1h klines for ${binanceSymbol} from Binance...`);

    try {
      const response = await withRetry(
        () => {
          return binanceClient.get('/klines', {
            params: { symbol: binanceSymbol, interval: '1h', limit: 720 }
          });
        },
        {
          maxRetries: 3,
          baseDelayMs: 1000,
          onRetry: (error) => {
            log.debug(`Binance historical klines retrying for ${binanceSymbol} | ${error.message}`);
          }
        }
      );

      if (!Array.isArray(response.data)) {
        log.warn(`Invalid response format from Binance klines for ${binanceSymbol}`);
        continue;
      }

      let inserted = 0;
      for (const k of response.data) {
        // k format: [ openTime, open, high, low, close, volume, closeTime, ... ]
        const openTime = k[0];
        const openPrice = parseFloat(k[1]);
        const highPrice = parseFloat(k[2]);
        const lowPrice = parseFloat(k[3]);
        const closePrice = parseFloat(k[4]);
        const volume = parseFloat(k[5]);
        const closeTime = k[6];

        try {
          await InsertHistoricalKline(binanceSymbol, openTime, openPrice, highPrice, lowPrice, closePrice, volume, closeTime);
          inserted++;
        } catch (err) {
          log.warn(`Failed to insert historical kline for ${binanceSymbol} at ${openTime}: ${err.message}`);
        }
      }

      log.info(`Successfully synced ${inserted} historical klines for ${binanceSymbol}.`);
    } catch (error) {
      log.error(`Failed to sync 30-day historical klines for ${binanceSymbol} | ${error.message}`);
    }
  }
};
