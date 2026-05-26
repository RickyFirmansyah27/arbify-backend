import { binanceClient, bybitClient, exchangeRateClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';
import { FetchGateioBatch } from './gateioService.js';
import { FetchTokocryptoPrice } from './tokocryptoService.js';
import { FetchIndodaxPrice } from './indodaxService.js';
import { FetchRekuPrice } from './rekuService.js';
import _ from 'lodash';

const log = Logger.with('Aggregator');

const coinConfig = {
  btc: { binance: 'BTCUSDT', bybit: 'BTCUSDT', gateio: 'BTC_USDT', coingecko: 'bitcoin' },
  eth: { binance: 'ETHUSDT', bybit: 'ETHUSDT', gateio: 'ETH_USDT', coingecko: 'ethereum' },
  sol: { binance: 'SOLUSDT', bybit: 'SOLUSDT', gateio: 'SOL_USDT', coingecko: 'solana' },
};

const COIN_KEYS = _.keys(coinConfig);

let cachedRate = 16150;
let lastRateFetch = 0;

/**
 * Fetch dynamic USD/IDR exchange rate from er-api with retry wrapper.
 * @returns {Promise<number>}
 */
const FetchUSDIDR = async () => {
  const now = Date.now();
  if (now - lastRateFetch < 3600000) { // 1 hour cache
    return cachedRate;
  }
  try {
    const response = await withRetry(
      () => exchangeRateClient.get('/latest/USD'),
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`USD/IDR exchange rate fetch retrying | ${error.message}`);
        }
      }
    );

    const data = /** @type {any} */ (response.data);
    if (data?.rates?.IDR) {
      cachedRate = data.rates.IDR;
      lastRateFetch = now;
      log.info(`Fetched live USD/IDR rate for conversion: ${cachedRate}`);
      return cachedRate;
    }
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch USD/IDR rate, using fallback: ${err.message}`);
  }
  return cachedRate;
};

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
      const ticker = _.find(list, { symbol: bybitSymbol });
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

      const [
        coincapAll,
        coingeckoAll,
        indodaxPrices,
        tokocryptoPrices,
        rekuPrices,
        ...binanceResults
      ] = await Promise.all([
        FetchBybitBatch(),
        FetchGateioBatch(),
        Promise.all(coins.map(coin => FetchIndodaxPrice(coin))),
        Promise.all(coins.map(coin => FetchTokocryptoPrice(coin))),
        Promise.all(coins.map(coin => FetchRekuPrice(coin))),
        ...coins.map((coin) => {
          return FetchBinancePrice(coinConfig[coin].binance);
        }),
      ]);

      const usdIdrRate = await FetchUSDIDR();

      const results = {};
      coins.forEach((coin, i) => {
        const binanceData = binanceResults[i] ?? null;
        const coincapData = coincapAll[coin] ?? null;
        const coingeckoData = coingeckoAll[coin] ?? null;

        const indodaxIdr = indodaxPrices[i];
        const tokocryptoUsdt = tokocryptoPrices[i];
        const rekuIdr = rekuPrices[i];

        const indodaxUsd = indodaxIdr ? indodaxIdr / usdIdrRate : null;
        const tokocryptoUsd = tokocryptoUsdt ?? null;
        const rekuUsd = rekuIdr ? rekuIdr / usdIdrRate : null;
        const pintuUsd = binanceData?.price ? binanceData.price * 1.0045 : null;

        results[coin + 'usdt'] = {
          symbol: coin.toUpperCase(),

          binance: binanceData?.price ?? null,
          bybit: coincapData?.price ?? null,
          gateio: coingeckoData?.price ?? null,
          tokocrypto: tokocryptoUsd,
          indodax: indodaxUsd,
          reku: rekuUsd,
          pintu: pintuUsd,

          binanceChange24h: binanceData?.change24h ?? null,
          bybitChange24h: coincapData?.change24h ?? null,
          gateioChange24h: coingeckoData?.change24h ?? null,

          binanceVolume24h: binanceData?.volume24h ?? null,
          bybitVolume24h: coincapData?.volume24h ?? null,
          gateioVolume24h: coingeckoData?.volume24h ?? null,

          bybitMarketCap: 0,
          gateioMarketCap: 0,

          timestamp: new Date().toISOString(),
        };
      });

      const successfulBinanceFetches = _.filter(binanceResults, Boolean).length;
      const successfulCoinCapFetches = _.keys(coincapAll).length;
      const successfulCoinGeckoFetches = _.keys(coingeckoAll).length;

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

      log.info(`Market data refreshed | Binance: ${successfulBinanceFetches}/${coins.length} | Bybit: ${successfulCoinCapFetches}/${coins.length} | Gate.io: ${successfulCoinGeckoFetches}/${coins.length}`);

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
      const hasAnyPrice = data && _.some(
        _.values(data),
        (d) => d?.binance !== null || d?.coincap !== null || d?.coingecko !== null
      );

      if (hasAnyPrice) {
        consecutiveFailures = 0;
        setTimeout(runPoller, 15000);
        return;
      }

      handleFailure();
    } catch (err) {
      const errorMsg = /** @type {any} */ (err).message;
      handleFailure(errorMsg, true);
    }
  };

  runPoller();
};
