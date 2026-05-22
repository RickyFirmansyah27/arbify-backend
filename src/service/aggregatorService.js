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
      volume24h: parseFloat(tickerData.quoteVolume),   // volume denominated in USDT
      marketCap: null,                                 // not available on ticker endpoint
    };
  } catch (error) {
    log.warn(`Failed to fetch Binance price for ${symbol} | ${error.message}`);
  }
  return null;
};

/**
 * Fetch a single asset from CoinCap v3 via GET /assets/{id}.
 * Full response includes price, 24h change %, 24h volume, and market cap.
 * Returns { price, change24h, volume24h, marketCap } or null on failure.
 */
const FetchCoinCapAsset = async (slug) => {
  if (!config.coincap.apiKey) {
    log.warn('CoinCap API key not configured — skipping');
    return null;
  }
  try {
    const response = await withRetry(
      () => {
        return coincapClient.get(`/assets/${slug}`);
      },
      { 
        maxRetries: 3, 
        baseDelayMs: 1000, 
        onRetry: (error) => {
          log.debug(`CoinCap ${slug} retrying | ${error.message}`);
        } 
      }
    );
    const assetData = response.data?.data;
    if (!assetData?.priceUsd) {
      return null;
    }
    return {
      price: parseFloat(assetData.priceUsd),
      change24h: parseFloat(assetData.changePercent24Hr ?? 0),
      volume24h: parseFloat(assetData.volumeUsd24Hr ?? 0),
      marketCap: parseFloat(assetData.marketCapUsd ?? 0),
    };
  } catch (error) {
    log.warn(`Failed to fetch CoinCap asset for ${slug} | ${error.message}`);
  }
  return null;
};

/**
 * Fetch BTC, ETH, SOL from CoinCap in parallel (3 × /assets/{id}).
 * Returns { btc: {...}, eth: {...}, sol: {...} } — absent keys = failed/skipped.
 */
const FetchCoinCapAll = async () => {
  const results = await Promise.all(
    COIN_KEYS.map((coin) => {
      return FetchCoinCapAsset(coinConfig[coin].coincap);
    })
  );
  const out = {};
  COIN_KEYS.forEach((coin, i) => {
    if (results[i]) {
      out[coin] = results[i];
    }
  });
  return out;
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
    FetchCoinCapAll(),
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
  const [binance, coincap, coingeckoAll] = await Promise.all([
    FetchBinancePrice('BTCUSDT'),
    FetchCoinCapAsset('bitcoin'),
    FetchCoinGeckoBatch(),
  ]);

  const binanceStatus = binance ? 'UP' : 'DOWN';
  const coincapStatus = coincap ? 'UP' : 'DOWN';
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
