import { binanceClient, bybitClient, coingeckoClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';
import { config } from '../config/globalConfig.js';

const log = Logger.with('Aggregator');

const coinConfig = {
  btc: { binance: 'BTCUSDT', bybit: 'BTCUSDT', coingecko: 'bitcoin' },
  eth: { binance: 'ETHUSDT', bybit: 'ETHUSDT', coingecko: 'ethereum' },
  sol: { binance: 'SOLUSDT', bybit: 'SOLUSDT', coingecko: 'solana' },
};

const COIN_KEYS = Object.keys(coinConfig);

// ─── Source fetchers ─────────────────────────────────────────────────────────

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

const FetchBybitBatch = async () => {
  try {
    const response = await withRetry(
      () => {
        return bybitClient.get('/market/tickers', {
          params: { category: 'linear' }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Bybit batch tickers retrying | ${error.message}`);
        }
      }
    );

    const list = response.data?.result?.list;
    if (!Array.isArray(list)) {
      return {};
    }

    const out = {};
    COIN_KEYS.forEach((coin) => {
      const bybitSymbol = coinConfig[coin].bybit;
      const ticker = list.find((item) => item.symbol === bybitSymbol);
      if (ticker?.lastPrice) {
        const last = parseFloat(ticker.lastPrice);
        const prev = parseFloat(ticker.prevPrice24h);
        const changePercent = prev > 0 ? ((last - prev) / prev) * 100 : 0;

        out[coin] = {
          price: last,
          change24h: changePercent,
          volume24h: parseFloat(ticker.volume24h ?? 0),
          marketCap: 0,
        };
      }
    });
    return out;
  } catch (error) {
    log.warn(`Failed to fetch Bybit ticker batch | ${error.message}`);
  }
  return {};
};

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

let latestMarketData = null;
let latestHealthStatus = {
  binance: 'UP',
  coincap: 'UP',
  coingecko: 'UP',
  status: 'UP'
};
let activeMarketDataPromise = null;

// ─── Main aggregator ──────────────────────────────────────────────────────────

export const GetMarketDataFromSources = async () => {
  if (activeMarketDataPromise) {
    log.info('Awaiting active market data fetch already in progress...');
    return activeMarketDataPromise;
  }

  activeMarketDataPromise = (async () => {
    try {
      const coins = COIN_KEYS;

      const [coincapAll, coingeckoAll, ...binanceResults] = await Promise.all([
        FetchBybitBatch(),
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

          binance: binanceData?.price ?? null,
          coincap: coincapData?.price ?? null,
          coingecko: coingeckoData?.price ?? null,

          binanceChange24h: binanceData?.change24h ?? null,
          coincapChange24h: coincapData?.change24h ?? null,
          coingeckoChange24h: coingeckoData?.change24h ?? null,

          binanceVolume24h: binanceData?.volume24h ?? null,
          coincapVolume24h: coincapData?.volume24h ?? null,
          coingeckoVolume24h: coingeckoData?.volume24h ?? null,

          coincapMarketCap: coincapData?.marketCap ?? null,
          coingeckoMarketCap: coingeckoData?.marketCap ?? null,

          timestamp: new Date().toISOString(),
        };
      });

      const successfulBinanceFetches = binanceResults.filter(Boolean).length;
      const successfulCoinCapFetches = Object.keys(coincapAll).length;
      const successfulCoinGeckoFetches = Object.keys(coingeckoAll).length;

      // Update health status based on these fetches
      const binanceStatus = successfulBinanceFetches > 0 ? 'UP' : 'DOWN';
      const coincapStatus = successfulCoinCapFetches > 0 ? 'UP' : 'DOWN';
      const coingeckoStatus = successfulCoinGeckoFetches > 0 ? 'UP' : 'DOWN';

      let status = 'UP';
      if (binanceStatus === 'DOWN' || coincapStatus === 'DOWN' || coingeckoStatus === 'DOWN') {
        status = 'DEGRADED';
      }
      if (binanceStatus === 'DOWN' && coincapStatus === 'DOWN' && coingeckoStatus === 'DOWN') {
        status = 'DOWN';
      }

      latestHealthStatus = {
        binance: binanceStatus,
        coincap: coincapStatus,
        coingecko: coingeckoStatus,
        status
      };

      log.info(`Market data refreshed | Binance: ${successfulBinanceFetches}/${coins.length} | Bybit: ${successfulCoinCapFetches}/${coins.length} | CoinGecko: ${successfulCoinGeckoFetches}/${coins.length}`);

      latestMarketData = results;
      return results;
    } finally {
      activeMarketDataPromise = null;
    }
  })();

  return activeMarketDataPromise;
};

// ─── Health check ─────────────────────────────────────────────────────────────

export const CheckIntegrationsHealth = async () => {
  if (latestMarketData) {
    return latestHealthStatus;
  }
  if (activeMarketDataPromise) {
    await activeMarketDataPromise;
    return latestHealthStatus;
  }
  await GetMarketDataFromSources();
  return latestHealthStatus;
};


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

