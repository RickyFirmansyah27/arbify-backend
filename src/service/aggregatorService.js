import { binanceClient, coincapClient, coingeckoClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';
import { config } from '../config/globalConfig.js';

const log = Logger.with('Aggregator');

let dataCache = null;
let cacheTime = 0;

const coinConfig = {
  btc: { binance: 'BTCUSDT', coincap: 'bitcoin', coingecko: 'bitcoin' },
  eth: { binance: 'ETHUSDT', coincap: 'ethereum', coingecko: 'ethereum' },
  sol: { binance: 'SOLUSDT', coincap: 'solana', coingecko: 'solana' },
};

const COIN_KEYS = Object.keys(coinConfig);

// ─── Source fetchers ─────────────────────────────────────────────────────────

/**
 * Fetch 24-hour ticker from Binance for a given symbol (e.g. "BTCUSDT").
 * Returns { price, change24h, volume24h, marketCap } or null on failure.
 */
const FetchBinancePrice = async (symbol) => {
  try {
    const response = await binanceClient.get('/ticker/24hr', { params: { symbol } });
    const tickerData = response.data;
    if (!tickerData?.lastPrice) {
      return null;
    }
    return {
      price: parseFloat(tickerData.lastPrice),
      change24h: parseFloat(tickerData.priceChangePercent),
      volume24h: parseFloat(tickerData.quoteVolume),
      marketCap: null,
    };
  } catch (error) {
    log.warn(`Failed to fetch Binance price for ${symbol} | ${error.message}`);
  }
  return null;
};

/**
 * Fetch all coins from CoinCap in a single batch via GET /assets?ids=bitcoin,ethereum,solana.
 * Full response includes price, 24h change %, 24h volume, and market cap.
 * Returns { btc: {...}, eth: {...}, sol: {...} } — empty obj on failure/skipped.
 */
const FetchCoinCapBatch = async () => {
  if (!config.coincap.apiKey) {
    log.warn('CoinCap API key not configured — skipping');
    return {};
  }
  const ids = COIN_KEYS.map((coin) => coinConfig[coin].coincap).join(',');
  try {
    const response = await withRetry(
      () => {
        return coincapClient.get('/assets', {
          params: { ids }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`CoinCap batch retrying | ${error.message}`);
        }
      }
    );
    const assetList = response.data?.data;
    if (!Array.isArray(assetList)) {
      return {};
    }
    const out = {};
    COIN_KEYS.forEach((coin) => {
      const slug = coinConfig[coin].coincap;
      const assetData = assetList.find((item) => item.id === slug);
      if (assetData?.priceUsd) {
        out[coin] = {
          price: parseFloat(assetData.priceUsd),
          change24h: parseFloat(assetData.changePercent24Hr ?? 0),
          volume24h: parseFloat(assetData.volumeUsd24Hr ?? 0),
          marketCap: parseFloat(assetData.marketCapUsd ?? 0),
        };
      }
    });
    return out;
  } catch (error) {
    log.warn(`Failed to fetch CoinCap asset batch | ${error.message}`);
  }
  return {};
};

/**
 * Fetch all 3 coins from CoinGecko in a single batch via GET /simple/price.
 * Includes price, 24h change %, 24h volume, and market cap.
 * Returns { bitcoin: {...}, ethereum: {...}, solana: {...} } — empty obj on failure.
 */
const FetchCoinGeckoBatch = async () => {
  const ids = Object.values(coinConfig).map((coin) => {
    return coin.coingecko;
  }).join(',');
  try {
    const response = await withRetry(
      () => {
        return coingeckoClient.get('/simple/price', {
          params: {
            ids,
            vs_currencies: 'usd',
            include_24hr_change: 'true',
            include_24hr_vol: 'true',
            include_market_cap: 'true',
            precision: 'full',
          },
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1500,
        onRetry: (error) => {
          log.debug(`CoinGecko batch retrying | ${error.message}`);
        }
      }
    );

    if (!response.data || typeof response.data !== 'object') {
      return {};
    }

    const result = {};
    for (const [coinId, marketData] of Object.entries(response.data)) {
      if (typeof marketData?.usd !== 'number') {
        continue;
      }
      result[coinId] = {
        price: marketData.usd,
        change24h: marketData.usd_24h_change ?? 0,
        volume24h: marketData.usd_24h_vol ?? 0,
        marketCap: marketData.usd_market_cap ?? 0,
      };
    }
    return result;
  } catch (error) {
    log.warn(`Failed to fetch CoinGecko batch prices | ${error.message}`);
  }
  return {};
};

// ─── Main aggregator ──────────────────────────────────────────────────────────

export const GetMarketDataFromSources = async () => {
  const now = Date.now();
  if (dataCache && now - cacheTime < config.cache.ttlMs) {
    return dataCache;
  }

  const coins = COIN_KEYS;

  // All 3 source groups run in parallel
  const [coincapAll, coingeckoAll, ...binanceResults] = await Promise.all([
    FetchCoinCapBatch(),
    FetchCoinGeckoBatch(),
    ...coins.map((coin) => {
      return FetchBinancePrice(coinConfig[coin].binance);
    }),
  ]);

  const results = {};
  coins.forEach((coin, i) => {
    const coinItemConfig = coinConfig[coin];
    const binanceData = binanceResults[i] ?? null;
    const coincapData = coincapAll[coin] ?? null;
    const coingeckoData = coingeckoAll[coinItemConfig.coingecko] ?? null;

    results[coin + 'usdt'] = {
      symbol: coin.toUpperCase(),

      // Prices
      binance: binanceData?.price ?? null,
      coincap: coincapData?.price ?? null,
      coingecko: coingeckoData?.price ?? null,

      // 24h change %
      binanceChange24h: binanceData?.change24h ?? null,
      coincapChange24h: coincapData?.change24h ?? null,
      coingeckoChange24h: coingeckoData?.change24h ?? null,

      // 24h volume (USD)
      binanceVolume24h: binanceData?.volume24h ?? null,
      coincapVolume24h: coincapData?.volume24h ?? null,
      coingeckoVolume24h: coingeckoData?.volume24h ?? null,

      // Market cap (USD) — Binance ticker does not provide this
      coincapMarketCap: coincapData?.marketCap ?? null,
      coingeckoMarketCap: coingeckoData?.marketCap ?? null,

      timestamp: new Date().toISOString(),
    };
  });

  const hasAnyPrice = coins.some((coin) => {
    const tickerData = results[coin + 'usdt'];
    return tickerData?.binance !== null || tickerData?.coincap !== null || tickerData?.coingecko !== null;
  });

  if (hasAnyPrice) {
    dataCache = results;
    cacheTime = now;
  }

  const successfulBinanceFetches = binanceResults.filter(Boolean).length;
  const successfulCoinCapFetches = Object.keys(coincapAll).length;
  const successfulCoinGeckoFetches = Object.keys(coingeckoAll).length;
  log.info(`Market data refreshed | Binance: ${successfulBinanceFetches}/${coins.length} | CoinCap: ${successfulCoinCapFetches}/${coins.length} | CoinGecko: ${successfulCoinGeckoFetches}/${coins.length}`);

  return results;
};

// ─── Health check ─────────────────────────────────────────────────────────────

export const CheckIntegrationsHealth = async () => {
  const [binance, coincapAll, coingeckoAll] = await Promise.all([
    FetchBinancePrice('BTCUSDT'),
    FetchCoinCapBatch(),
    FetchCoinGeckoBatch(),
  ]);

  const binanceStatus = binance ? 'UP' : 'DOWN';
  const coincapStatus = (coincapAll && coincapAll.btc) ? 'UP' : 'DOWN';
  const coingeckoStatus = coingeckoAll.bitcoin ? 'UP' : 'DOWN';

  let status = 'UP';
  if (binanceStatus === 'DOWN' || coincapStatus === 'DOWN' || coingeckoStatus === 'DOWN') {
    status = 'DEGRADED';
  }
  if (binanceStatus === 'DOWN' && coincapStatus === 'DOWN' && coingeckoStatus === 'DOWN') {
    status = 'DOWN';
  }

  return { binance: binanceStatus, coincap: coincapStatus, coingecko: coingeckoStatus, status };
};

export const GetCachedMarketData = () => dataCache;

export const StartPricePoller = () => {
  log.info('Starting periodic price poller to keep cache fresh');

  let consecutiveFailures = 0;

  const handleFailure = (errorMessage = '', isError = false) => {
    consecutiveFailures += 1;
    const delay = Math.min(5000 * Math.pow(2, consecutiveFailures), 30000);
    const delaySec = delay / 1000;

    if (isError) {
      log.error(`Error in price poller execution: ${errorMessage} | backing off ${delaySec}s (failures: ${consecutiveFailures})`);
      setTimeout(runPoller, delay);
      return;
    }

    log.warn(`No prices received — backing off for ${delaySec}s (consecutive failures: ${consecutiveFailures})`);
    setTimeout(runPoller, delay);
  };

  const runPoller = async () => {
    try {
      const data = await GetMarketDataFromSources();
      const hasAnyPrice = data && Object.values(data).some(
        (d) => d?.binance !== null || d?.coincap !== null || d?.coingecko !== null
      );

      if (hasAnyPrice) {
        consecutiveFailures = 0;
        setTimeout(runPoller, 15000);
        return;
      }

      handleFailure();
    } catch (err) {
      handleFailure(err.message, true);
    }
  };

  runPoller();
};

