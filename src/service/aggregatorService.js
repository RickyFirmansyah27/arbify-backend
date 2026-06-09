import { binanceClient, bybitClient, exchangeRateClient, withRetry } from '../infrastructure/config/axiosClient.js';
import { Logger } from '../infrastructure/logger/index.js';
import { coinConfig, COIN_KEYS } from '../infrastructure/config/coinConfig.js';
import { FetchGateioBatch } from './gateioService.js';
import { FetchTokocryptoBatch } from './tokocryptoService.js';
import { FetchIndodaxBatch } from './indodaxService.js';
import { FetchRekuBatch } from './rekuService.js';
import { FetchPintuBatch } from './pintuService.js';
import _ from 'lodash';

const log = Logger.with('Aggregator');
// coinConfig & COIN_KEYS imported from shared config/coinConfig.js

let cachedRate = 16200; // Updated fallback — more accurate for May 2026
let lastRateFetch = 0;

/**
 * Returns the last fetched USD/IDR rate from the in-memory cache.
 * Safe to call synchronously — never triggers a new fetch.
 * Used by marketController to expose rate to the frontend (BUG-11 fix).
 * @returns {number}
 */
export const GetCachedUSDIDR = () => cachedRate;

/**
 * Fetch dynamic USD/IDR exchange rate from er-api with retry wrapper.
 * Falls back to a secondary source if primary fails.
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

const FetchBinanceBatch = async () => {
  try {
    // FIX: Gunakan dua endpoint paralel:
    // 1. bookTicker → bid/ask real-time dari orderbook (untuk spread calculation yang akurat)
    // 2. ticker/24hr → metadata (change24h, volume24h) untuk display
    const [bookRes, statsRes] = await Promise.all([
      withRetry(
        () => binanceClient.get('/ticker/bookTicker'),
        {
          maxRetries: 3,
          baseDelayMs: 1000,
          onRetry: (error) => {
            log.debug(`Binance bookTicker fetch retrying | ${error.message}`);
          }
        }
      ),
      withRetry(
        () => binanceClient.get('/ticker/24hr'),
        {
          maxRetries: 3,
          baseDelayMs: 1000,
          onRetry: (error) => {
            log.debug(`Binance 24hr ticker fetch retrying | ${error.message}`);
          }
        }
      ).catch(() => ({ data: [] })) // 24hr adalah data sekunder, boleh gagal
    ]);

    const bookList  = Array.isArray(bookRes.data)  ? bookRes.data  : [];
    const statsList = Array.isArray(statsRes.data) ? statsRes.data : [];

    // Build stats lookup map untuk O(1) access
    const statsMap = {};
    statsList.forEach(t => { statsMap[t.symbol] = t; });

    const out = {};
    COIN_KEYS.forEach(coin => {
      const binanceSymbol = coinConfig[coin].binance;
      const book  = _.find(bookList, { symbol: binanceSymbol });
      const stats = statsMap[binanceSymbol];

      if (book && book.bidPrice && book.askPrice) {
        const bid  = parseFloat(book.bidPrice);
        const ask  = parseFloat(book.askPrice);
        const mid  = (bid + ask) / 2; // mid-price sebagai referensi harga
        out[coin] = {
          price:     mid,
          bid:       bid,
          ask:       ask,
          change24h: stats ? parseFloat(stats.priceChangePercent) : 0,
          volume24h: stats ? parseFloat(stats.quoteVolume)        : 0,
          marketCap: null
        };
      }
    });

    log.debug(`Binance bookTicker: fetched ${Object.keys(out).length}/${COIN_KEYS.length} coins with live bid/ask`);
    return out;
  } catch (error) {
    log.warn(`Failed to fetch Binance bookTicker | ${error.message}`);
  }
  return {};
};

const FetchBybitBatch = async () => {
  try {
    const response = await withRetry(
      () => {
        return bybitClient.get('/market/tickers', {
          params: { category: 'spot' } // FIX: use 'spot' not 'linear' for spot prices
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
          bid:   parseFloat(ticker.bid1Price ?? last),
          ask:   parseFloat(ticker.ask1Price ?? last),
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
  binance: { status: 'UP', latency: 0 },
  bybit: { status: 'UP', latency: 0 },
  gateio: { status: 'UP', latency: 0 },
  tokocrypto: { status: 'UP', latency: 0 },
  indodax: { status: 'UP', latency: 0 },
  reku: { status: 'UP', latency: 0 },
  pintu: { status: 'UP', latency: 0 },
  status: 'UP'
};
let activeMarketDataPromise = null;

const COOLDOWN_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const apiFailures = {};
const apiCooldowns = {};
const apiLatencies = {};

/**
 * Executes a fetch function with circuit breaker protection.
 * @param {string} source
 * @param {() => Promise<object>} fetchFn
 * @returns {Promise<object>}
 */
const withCircuitBreaker = async (source, fetchFn) => {
  apiCooldowns[source] ??= 0;
  apiFailures[source] ??= 0;

  if (Date.now() < apiCooldowns[source]) {
    log.info(`Exchange ${source} API is in cooldown state. Skipping network fetch.`);
    apiLatencies[source] = -1;
    return {};
  }

  const start = Date.now();
  try {
    const data = await fetchFn();
    const hasKeys = data && Object.keys(data).length > 0;
    if (hasKeys) {
      apiFailures[source] = 0;
      apiLatencies[source] = Date.now() - start;
      return data;
    }

    throw new Error(`Empty batch data received from ${source}`);
  } catch (error) {
    const err = /** @type {any} */ (error);
    apiFailures[source]++;
    apiLatencies[source] = -1;
    log.warn(`Circuit breaker warning: ${source} fetch failed (${apiFailures[source]}/3) | ${err.message}`);
    if (apiFailures[source] >= 3) {
      apiCooldowns[source] = Date.now() + COOLDOWN_DURATION_MS;
      log.warn(`CRITICAL: Exchange ${source} entered cooldown for 5 minutes due to consecutive failures.`);
    }
    return {};
  }
};

// ─── Main aggregator ──────────────────────────────────────────────────────────

export const GetMarketDataFromSources = async () => {
  if (activeMarketDataPromise) {
    log.info('Awaiting active market data fetch already in progress...');
    return activeMarketDataPromise;
  }

  activeMarketDataPromise = (async () => {
    try {
      const coins = COIN_KEYS;

      // Make exactly 1 REST request per CEX batch with circuit breaker protection
      const [
        binanceBatch,
        bybitBatch,
        gateioBatch,
        tokocryptoBatch,
        indodaxBatch,
        rekuBatch,
        pintuBatch
      ] = await Promise.all([
        withCircuitBreaker('binance', FetchBinanceBatch),
        withCircuitBreaker('bybit', FetchBybitBatch),
        withCircuitBreaker('gateio', FetchGateioBatch),
        withCircuitBreaker('tokocrypto', FetchTokocryptoBatch),
        withCircuitBreaker('indodax', FetchIndodaxBatch),
        withCircuitBreaker('reku', FetchRekuBatch),
        withCircuitBreaker('pintu', FetchPintuBatch)
      ]);

      const usdIdrRate = await FetchUSDIDR();

      const results = {};
      coins.forEach((coin) => {
        const binanceData = binanceBatch[coin] ?? null;
        const bybitData   = bybitBatch[coin]   ?? null;
        const gateioData  = gateioBatch[coin]  ?? null;

        const binancePrice = binanceData?.price ?? null;
        const binanceBid   = binanceData?.bid   ?? null;
        const binanceAsk   = binanceData?.ask   ?? null;

        const bybitPrice   = bybitData?.price   ?? null;
        const bybitBid     = bybitData?.bid     ?? null;
        const bybitAsk     = bybitData?.ask     ?? null;

        const gateioPrice  = gateioData?.price  ?? null;
        const gateioBid    = gateioData?.bid    ?? null;
        const gateioAsk    = gateioData?.ask    ?? null;

        // ─── IDR Exchange Prices ───────────────────────────────────────────────
        const tokocryptoData = tokocryptoBatch[coin] ?? null; // USDT object
        const indodaxData     = indodaxBatch[coin]    ?? null; // IDR object
        const rekuData        = rekuBatch[coin]        ?? null; // IDR object
        const pintuData       = pintuBatch[coin]       ?? null; // IDR object

        const tokocryptoPriceRaw = tokocryptoData?.price ?? null;
        const tokocryptoBidRaw   = tokocryptoData?.bid   ?? null;
        const tokocryptoAskRaw   = tokocryptoData?.ask   ?? null;

        const indodaxPriceRaw    = indodaxData?.price ?? null;
        const indodaxBidRaw      = indodaxData?.bid   ?? null;
        const indodaxAskRaw      = indodaxData?.ask   ?? null;

        const rekuPriceRaw       = rekuData?.price ?? null;
        const rekuBidRaw         = rekuData?.bid   ?? null;
        const rekuAskRaw         = rekuData?.ask   ?? null;

        const pintuPriceRaw      = pintuData?.price ?? null;
        const pintuBidRaw        = pintuData?.bid   ?? null;
        const pintuAskRaw        = pintuData?.ask   ?? null;

        // Convert IDR prices to USD for unified comparison in scanner
        const indodaxUsdRaw    = (indodaxPriceRaw && usdIdrRate > 0) ? indodaxPriceRaw / usdIdrRate : null;
        const indodaxBidUsdRaw = (indodaxBidRaw && usdIdrRate > 0)   ? indodaxBidRaw / usdIdrRate   : null;
        const indodaxAskUsdRaw = (indodaxAskRaw && usdIdrRate > 0)   ? indodaxAskRaw / usdIdrRate   : null;

        const tokocryptoUsdRaw    = tokocryptoPriceRaw;
        const tokocryptoBidUsdRaw = tokocryptoBidRaw;
        const tokocryptoAskUsdRaw = tokocryptoAskRaw;

        const rekuUsdRaw    = (rekuPriceRaw && usdIdrRate > 0) ? rekuPriceRaw / usdIdrRate : null;
        const rekuBidUsdRaw = (rekuBidRaw && usdIdrRate > 0)   ? rekuBidRaw / usdIdrRate   : null;
        const rekuAskUsdRaw = (rekuAskRaw && usdIdrRate > 0)   ? rekuAskRaw / usdIdrRate   : null;

        const pintuUsdRaw    = (pintuPriceRaw && usdIdrRate > 0) ? pintuPriceRaw / usdIdrRate : null;
        const pintuBidUsdRaw = (pintuBidRaw && usdIdrRate > 0)   ? pintuBidRaw / usdIdrRate   : null;
        const pintuAskUsdRaw = (pintuAskRaw && usdIdrRate > 0)   ? pintuAskRaw / usdIdrRate   : null;

        // Anomaly Detection: Discard prices that deviate from global benchmark by more than 30%
        const refPrice = binancePrice ?? bybitPrice ?? gateioPrice ?? null;
        const isAnomaly = (priceUsd, exchangeName) => {
          if (!priceUsd || !refPrice) return false;
          const deviation = Math.abs((priceUsd - refPrice) / refPrice);
          if (deviation > 0.30) {
            log.warn(`[ANOMALY] Discarded ${exchangeName} price for ${coin.toUpperCase()}: $${priceUsd.toFixed(4)} vs benchmark $${refPrice.toFixed(4)} (deviation: ${(deviation * 100).toFixed(2)}%)`);
            return true;
          }
          return false;
        };

        const indodaxUsd    = isAnomaly(indodaxUsdRaw, 'indodax') ? null : indodaxUsdRaw;
        const indodaxBidUsd = indodaxUsd ? indodaxBidUsdRaw : null;
        const indodaxAskUsd = indodaxUsd ? indodaxAskUsdRaw : null;

        const tokocryptoUsd    = isAnomaly(tokocryptoUsdRaw, 'tokocrypto') ? null : tokocryptoUsdRaw;
        const tokocryptoBidUsd = tokocryptoUsd ? tokocryptoBidUsdRaw : null;
        const tokocryptoAskUsd = tokocryptoUsd ? tokocryptoAskUsdRaw : null;

        const rekuUsd    = isAnomaly(rekuUsdRaw, 'reku') ? null : rekuUsdRaw;
        const rekuBidUsd = rekuUsd ? rekuBidUsdRaw : null;
        const rekuAskUsd = rekuUsd ? rekuAskUsdRaw : null;

        const pintuUsd    = isAnomaly(pintuUsdRaw, 'pintu') ? null : pintuUsdRaw;
        const pintuBidUsd = pintuUsd ? pintuBidUsdRaw : null;
        const pintuAskUsd = pintuUsd ? pintuAskUsdRaw : null;

        results[coin + 'usdt'] = {
          symbol: coin.toUpperCase(),

          // Main prices for backwards compatibility in display & Turso DB snapshots
          binance:    binancePrice,
          bybit:      bybitPrice,
          gateio:     gateioPrice,
          tokocrypto: tokocryptoUsd,
          indodax:    indodaxUsd,
          reku:       rekuUsd,
          pintu:      pintuUsd,

          // Executable Bid prices (USD equivalent)
          binance_bid:    binanceBid,
          bybit_bid:      bybitBid,
          gateio_bid:     gateioBid,
          tokocrypto_bid: tokocryptoBidUsd,
          indodax_bid:    indodaxBidUsd,
          reku_bid:       rekuBidUsd,
          pintu_bid:      pintuBidUsd,

          // Executable Ask prices (USD equivalent)
          binance_ask:    binanceAsk,
          bybit_ask:      bybitAsk,
          gateio_ask:     gateioAsk,
          tokocrypto_ask: tokocryptoAskUsd,
          indodax_ask:    indodaxAskUsd,
          reku_ask:       rekuAskUsd,
          pintu_ask:      pintuAskUsd,

          // Raw values for DB storage (tokocrypto in USDT, rest in IDR)
          tokocrypto_raw: tokocryptoUsd ? tokocryptoPriceRaw : null,
          indodax_raw:    indodaxUsd    ? indodaxPriceRaw : null,
          reku_raw:       rekuUsd       ? rekuPriceRaw : null,
          pintu_raw:      pintuUsd      ? pintuPriceRaw : null,

          binanceChange24h: binanceData?.change24h ?? null,
          bybitChange24h:   bybitData?.change24h   ?? null,
          gateioChange24h:  gateioData?.change24h  ?? null,

          binanceVolume24h: binanceData?.volume24h ?? null,
          bybitVolume24h:   bybitData?.volume24h   ?? null,
          gateioVolume24h:  gateioData?.volume24h  ?? null,

          bybitMarketCap:  0,
          gateioMarketCap: 0,

          usdIdrRate: usdIdrRate,

          timestamp: new Date().toISOString(),
        };
      });

      const successfulBinanceFetches = _.keys(binanceBatch).length;
      const successfulBybitFetches   = _.keys(bybitBatch).length;
      const successfulGateioFetches  = _.keys(gateioBatch).length;
      const successfulTokocryptoFetches = _.keys(tokocryptoBatch).length;
      const successfulIndodaxFetches = _.keys(indodaxBatch).length;
      const successfulRekuFetches = _.keys(rekuBatch).length;
      const successfulPintuFetches = _.keys(pintuBatch).length;

      const binanceStatus = successfulBinanceFetches > 0 ? 'UP' : 'DOWN';
      const bybitStatus   = successfulBybitFetches   > 0 ? 'UP' : 'DOWN';
      const gateioStatus  = successfulGateioFetches  > 0 ? 'UP' : 'DOWN';
      const tokocryptoStatus = successfulTokocryptoFetches > 0 ? 'UP' : 'DOWN';
      const indodaxStatus = successfulIndodaxFetches > 0 ? 'UP' : 'DOWN';
      const rekuStatus = successfulRekuFetches > 0 ? 'UP' : 'DOWN';
      const pintuStatus = successfulPintuFetches > 0 ? 'UP' : 'DOWN';

      const allExchanges = [
        { name: 'binance', status: binanceStatus },
        { name: 'bybit', status: bybitStatus },
        { name: 'gateio', status: gateioStatus },
        { name: 'tokocrypto', status: tokocryptoStatus },
        { name: 'indodax', status: indodaxStatus },
        { name: 'reku', status: rekuStatus },
        { name: 'pintu', status: pintuStatus }
      ];

      const upCount = allExchanges.filter(e => e.status === 'UP').length;
      let status = 'UP';
      if (upCount === 0) {
        status = 'DOWN';
      }
      if (upCount > 0 && upCount < allExchanges.length) {
        status = 'DEGRADED';
      }

      latestHealthStatus = {
        binance: { status: binanceStatus, latency: apiLatencies['binance'] ?? 0 },
        bybit: { status: bybitStatus, latency: apiLatencies['bybit'] ?? 0 },
        gateio: { status: gateioStatus, latency: apiLatencies['gateio'] ?? 0 },
        tokocrypto: { status: tokocryptoStatus, latency: apiLatencies['tokocrypto'] ?? 0 },
        indodax: { status: indodaxStatus, latency: apiLatencies['indodax'] ?? 0 },
        reku: { status: rekuStatus, latency: apiLatencies['reku'] ?? 0 },
        pintu: { status: pintuStatus, latency: apiLatencies['pintu'] ?? 0 },
        status
      };

      log.info(`Market data refreshed | Binance: ${successfulBinanceFetches}/${coins.length} | Bybit: ${successfulBybitFetches}/${coins.length} | Gate.io: ${successfulGateioFetches}/${coins.length} | Tokocrypto: ${successfulTokocryptoFetches}/${coins.length} | Indodax: ${successfulIndodaxFetches}/${coins.length} | Reku: ${successfulRekuFetches}/${coins.length} | Pintu: ${successfulPintuFetches}/${coins.length}`);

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
        (d) => d?.binance !== null || d?.bybit !== null || d?.gateio !== null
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

// ─── Cache Accessors (for scanner and other consumers) ────────────────────────

/**
 * Returns the latest cached market data snapshot synchronously.
 * @returns {typeof latestMarketData}
 */
export const GetCachedMarketData = () => latestMarketData;
