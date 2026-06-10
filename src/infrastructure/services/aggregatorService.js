import { Logger } from '../logger/index.js';
import { COIN_KEYS } from '../config/coinConfig.js';
import { CexExchangeGateway } from '../../adapters/gateways/CexExchangeGateway.js';
import _ from 'lodash';

const log = Logger.with('Aggregator');

const EXCHANGE_TIMEOUT_MS = 8000;

export const GetCachedUSDIDR = () => {
  return CexExchangeGateway.getCachedUsdIdr();
};

const withGlobalTimeout = async (source, fetchFn, timeoutMs) => {
  let timeoutId = null;
  const result = await Promise.race([
    fetchFn(),
    new Promise((resolve) => {
      timeoutId = setTimeout(() => {
        log.warn(`Exchange ${source} global timeout after ${timeoutMs}ms, returning empty`);
        resolve({});
      }, timeoutMs);
    })
  ]);
  // Cancel the timer if fetchFn won the race — prevents ghost WARN logs
  if (timeoutId !== null) {
    clearTimeout(timeoutId);
  }
  return result;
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

const COOLDOWN_DURATION_MS = 5 * 60 * 1000;
const apiFailures = {};
const apiCooldowns = {};
const apiLatencies = {};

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

export const GetMarketDataFromSources = async () => {
  if (activeMarketDataPromise) {
    log.info('Awaiting active market data fetch already in progress...');
    return activeMarketDataPromise;
  }

  activeMarketDataPromise = (async () => {
    try {
      const coins = COIN_KEYS;

      const withTimeout = (source, fn) =>
        withGlobalTimeout(source, () => withCircuitBreaker(source, fn), EXCHANGE_TIMEOUT_MS);

      const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

      const [
        binanceBatch,
        bybitBatch,
        gateioBatch,
        tokocryptoBatch,
        indodaxBatch,
        rekuBatch,
        pintuBatch
      ] = await Promise.all([
        withTimeout('binance', () => CexExchangeGateway.fetchBinanceBatch()),
        delay(100).then(() => withTimeout('bybit', () => CexExchangeGateway.fetchBybitBatch())),
        delay(200).then(() => withTimeout('gateio', () => CexExchangeGateway.fetchGateioBatch())),
        delay(300).then(() => withTimeout('tokocrypto', () => CexExchangeGateway.fetchTokocryptoBatch())),
        delay(400).then(() => withTimeout('indodax', () => CexExchangeGateway.fetchIndodaxBatch())),
        delay(500).then(() => withTimeout('reku', () => CexExchangeGateway.fetchRekuBatch())),
        delay(600).then(() => withTimeout('pintu', () => CexExchangeGateway.fetchPintuBatch()))
      ]);

      const usdIdrRate = await CexExchangeGateway.fetchUsdIdr();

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

        const tokocryptoData = tokocryptoBatch[coin] ?? null;
        const indodaxData     = indodaxBatch[coin]    ?? null;
        const rekuData        = rekuBatch[coin]        ?? null;
        const pintuData       = pintuBatch[coin]       ?? null;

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

        const refPrice = binancePrice ?? bybitPrice ?? gateioPrice ?? null;
        const isAnomaly = (priceUsd, exchangeName) => {
          if (!priceUsd || !refPrice) {
            return false;
          }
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

          binance:    binancePrice,
          bybit:      bybitPrice,
          gateio:     gateioPrice,
          tokocrypto: tokocryptoUsd,
          indodax:    indodaxUsd,
          reku:       rekuUsd,
          pintu:      pintuUsd,

          binance_bid:    binanceBid,
          bybit_bid:      bybitBid,
          gateio_bid:     gateioBid,
          tokocrypto_bid: tokocryptoBidUsd,
          indodax_bid:    indodaxBidUsd,
          reku_bid:       rekuBidUsd,
          pintu_bid:      pintuBidUsd,

          binance_ask:    binanceAsk,
          bybit_ask:      bybitAsk,
          gateio_ask:     gateioAsk,
          tokocrypto_ask: tokocryptoAskUsd,
          indodax_ask:    indodaxAskUsd,
          reku_ask:       rekuAskUsd,
          pintu_ask:      pintuAskUsd,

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

      // Count only coins that overlap with COIN_KEYS (what we actually use for arbitrage)
      const successfulBinanceFetches    = coins.filter((c) => binanceBatch[c]).length;
      const successfulBybitFetches      = coins.filter((c) => bybitBatch[c]).length;
      const successfulGateioFetches     = coins.filter((c) => gateioBatch[c]).length;
      const successfulTokocryptoFetches = coins.filter((c) => tokocryptoBatch[c]).length;
      const successfulIndodaxFetches    = coins.filter((c) => indodaxBatch[c]).length;
      const successfulRekuFetches       = coins.filter((c) => rekuBatch[c]).length;
      const successfulPintuFetches      = coins.filter((c) => pintuBatch[c]).length;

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

export const GetCachedMarketData = () => {
  return latestMarketData;
};
