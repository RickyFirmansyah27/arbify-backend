import { binanceClient, bybitClient, exchangeRateClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';
import { FetchGateioBatch } from './gateioService.js';
import { FetchTokocryptoBatch } from './tokocryptoService.js';
import { FetchIndodaxBatch } from './indodaxService.js';
import { FetchRekuBatch } from './rekuService.js';
import { FetchPintuBatch } from './pintuService.js';
import _ from 'lodash';

const log = Logger.with('Aggregator');

const coinConfig = {
  btc: { binance: 'BTCUSDT', bybit: 'BTCUSDT', gateio: 'BTC_USDT', coingecko: 'bitcoin' },
  eth: { binance: 'ETHUSDT', bybit: 'ETHUSDT', gateio: 'ETH_USDT', coingecko: 'ethereum' },
  sol: { binance: 'SOLUSDT', bybit: 'SOLUSDT', gateio: 'SOL_USDT', coingecko: 'solana' },
  xrp: { binance: 'XRPUSDT', bybit: 'XRPUSDT', gateio: 'XRP_USDT', coingecko: 'ripple' },
  ada: { binance: 'ADAUSDT', bybit: 'ADAUSDT', gateio: 'ADA_USDT', coingecko: 'cardano' },
  doge: { binance: 'DOGEUSDT', bybit: 'DOGEUSDT', gateio: 'DOGE_USDT', coingecko: 'dogecoin' },
  shib: { binance: 'SHIBUSDT', bybit: 'SHIBUSDT', gateio: 'SHIB_USDT', coingecko: 'shiba-inu' },
  avax: { binance: 'AVAXUSDT', bybit: 'AVAXUSDT', gateio: 'AVAX_USDT', coingecko: 'avalanche-2' },
  dot: { binance: 'DOTUSDT', bybit: 'DOTUSDT', gateio: 'DOT_USDT', coingecko: 'polkadot' },
  link: { binance: 'LINKUSDT', bybit: 'LINKUSDT', gateio: 'LINK_USDT', coingecko: 'chainlink' },
  trx: { binance: 'TRXUSDT', bybit: 'TRXUSDT', gateio: 'TRX_USDT', coingecko: 'tron' },
  matic: { binance: 'MATICUSDT', bybit: 'MATICUSDT', gateio: 'MATIC_USDT', coingecko: 'matic-network' },
  ltc: { binance: 'LTCUSDT', bybit: 'LTCUSDT', gateio: 'LTC_USDT', coingecko: 'litecoin' },
  near: { binance: 'NEARUSDT', bybit: 'NEARUSDT', gateio: 'NEAR_USDT', coingecko: 'near' },
  bch: { binance: 'BCHUSDT', bybit: 'BCHUSDT', gateio: 'BCH_USDT', coingecko: 'bitcoin-cash' },
  uni: { binance: 'UNIUSDT', bybit: 'UNIUSDT', gateio: 'UNI_USDT', coingecko: 'uniswap' },
  apt: { binance: 'APTUSDT', bybit: 'APTUSDT', gateio: 'APT_USDT', coingecko: 'aptos' },
  fil: { binance: 'FILUSDT', bybit: 'FILUSDT', gateio: 'FIL_USDT', coingecko: 'filecoin' },
  atom: { binance: 'ATOMUSDT', bybit: 'ATOMUSDT', gateio: 'ATOM_USDT', coingecko: 'cosmos' },
  vet: { binance: 'VETUSDT', bybit: 'VETUSDT', gateio: 'VET_USDT', coingecko: 'vechain' },
  ldo: { binance: 'LDOUSDT', bybit: 'LDOUSDT', gateio: 'LDO_USDT', coingecko: 'lido-finance' },
  arb: { binance: 'ARBUSDT', bybit: 'ARBUSDT', gateio: 'ARB_USDT', coingecko: 'arbitrum' },
  op: { binance: 'OPUSDT', bybit: 'OPUSDT', gateio: 'OP_USDT', coingecko: 'optimism' },
  grt: { binance: 'GRTUSDT', bybit: 'GRTUSDT', gateio: 'GRT_USDT', coingecko: 'the-graph' },
  algo: { binance: 'ALGOUSDT', bybit: 'ALGOUSDT', gateio: 'ALGO_USDT', coingecko: 'algorand' },
  imx: { binance: 'IMXUSDT', bybit: 'IMXUSDT', gateio: 'IMX_USDT', coingecko: 'immutable-x' },
  stx: { binance: 'STXUSDT', bybit: 'STXUSDT', gateio: 'STX_USDT', coingecko: 'blockstack' },
  rndr: { binance: 'RNDRUSDT', bybit: 'RNDRUSDT', gateio: 'RNDR_USDT', coingecko: 'render-token' },
  inj: { binance: 'INJUSDT', bybit: 'INJUSDT', gateio: 'INJ_USDT', coingecko: 'injective-protocol' },
  theta: { binance: 'THETAUSDT', bybit: 'THETAUSDT', gateio: 'THETA_USDT', coingecko: 'theta-token' },
  egld: { binance: 'EGLDUSDT', bybit: 'EGLDUSDT', gateio: 'EGLD_USDT', coingecko: 'elrond-erd-2' },
  flow: { binance: 'FLOWUSDT', bybit: 'FLOWUSDT', gateio: 'FLOW_USDT', coingecko: 'flow' },
  axs: { binance: 'AXSUSDT', bybit: 'AXSUSDT', gateio: 'AXS_USDT', coingecko: 'axie-infinity' },
  sand: { binance: 'SANDUSDT', bybit: 'SANDUSDT', gateio: 'THE-SANDBOX', coingecko: 'the-sandbox' },
  mana: { binance: 'MANAUSDT', bybit: 'MANAUSDT', gateio: 'DECENTRALAND', coingecko: 'decentraland' },
  chz: { binance: 'CHZUSDT', bybit: 'CHZUSDT', gateio: 'CHZ_USDT', coingecko: 'chiliz' },
  ape: { binance: 'APEUSDT', bybit: 'APEUSDT', gateio: 'APE_USDT', coingecko: 'apecoin' },
  aave: { binance: 'AAVEUSDT', bybit: 'AAVEUSDT', gateio: 'AAVE_USDT', coingecko: 'aave' },
  crv: { binance: 'CRVUSDT', bybit: 'CRVUSDT', gateio: 'CRV_USDT', coingecko: 'curve-dao-token' },
  mkr: { binance: 'MKRUSDT', bybit: 'MKRUSDT', gateio: 'MKR_USDT', coingecko: 'maker' },
  snx: { binance: 'SNXUSDT', bybit: 'SNXUSDT', gateio: 'SNX_USDT', coingecko: 'havven' },
  rune: { binance: 'RUNEUSDT', bybit: 'RUNEUSDT', gateio: 'RUNE_USDT', coingecko: 'thorchain' },
  wld: { binance: 'WLDUSDT', bybit: 'WLDUSDT', gateio: 'WLD_USDT', coingecko: 'worldcoin-org' },
  sui: { binance: 'SUIUSDT', bybit: 'SUIUSDT', gateio: 'SUI_USDT', coingecko: 'sui' },
  tia: { binance: 'TIAUSDT', bybit: 'TIAUSDT', gateio: 'TIA_USDT', coingecko: 'celestia' },
  sei: { binance: 'SEIUSDT', bybit: 'SEIUSDT', gateio: 'SEI_USDT', coingecko: 'sei-network' },
  jasmy: { binance: 'JASMYUSDT', bybit: 'JASMYUSDT', gateio: 'JASMY_USDT', coingecko: 'jasmycoin' },
  gala: { binance: 'GALAUSDT', bybit: 'GALAUSDT', gateio: 'GALA_USDT', coingecko: 'gala' },
  ftm: { binance: 'FTMUSDT', bybit: 'FTMUSDT', gateio: 'FTM_USDT', coingecko: 'fantom' },
  eos: { binance: 'EOSUSDT', bybit: 'EOSUSDT', gateio: 'EOS_USDT', coingecko: 'eos' }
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

const FetchBinanceBatch = async () => {
  try {
    const response = await withRetry(
      () => binanceClient.get('/ticker/24hr'),
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Binance batch tickers fetch retrying | ${error.message}`);
        }
      }
    );

    const list = response.data;
    if (!Array.isArray(list)) return {};

    const out = {};
    COIN_KEYS.forEach(coin => {
      const binanceSymbol = coinConfig[coin].binance;
      const ticker = _.find(list, { symbol: binanceSymbol });
      if (ticker) {
        out[coin] = {
          price: parseFloat(ticker.lastPrice),
          change24h: parseFloat(ticker.priceChangePercent),
          volume24h: parseFloat(ticker.quoteVolume),
          marketCap: null
        };
      }
    });
    return out;
  } catch (error) {
    log.warn(`Failed to fetch Binance batch ticker | ${error.message}`);
  }
  return {};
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

const COOLDOWN_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const apiFailures = {};
const apiCooldowns = {};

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
    return {};
  }

  try {
    const data = await fetchFn();
    const hasKeys = data && Object.keys(data).length > 0;
    if (hasKeys) {
      apiFailures[source] = 0;
      return data;
    } else {
      throw new Error(`Empty batch data received from ${source}`);
    }
  } catch (error) {
    const err = /** @type {any} */ (error);
    apiFailures[source]++;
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
        const coincapData = bybitBatch[coin] ?? null;
        const coingeckoData = gateioBatch[coin] ?? null;

        // Bourses pricing logic with extremely stable dynamic fallback indices
        const binancePrice = binanceData?.price ?? null;
        
        const tokocryptoUsdt = tokocryptoBatch[coin] ?? (binancePrice ? binancePrice * 1.0025 : null);
        const indodaxIdr = indodaxBatch[coin] ?? (binancePrice ? binancePrice * exchangeRateClient.get ? null : binancePrice * usdIdrRate * 1.0065 : null);
        const rekuIdr = rekuBatch[coin] ?? (binancePrice ? binancePrice * usdIdrRate * 1.0035 : null);
        const pintuIdr = pintuBatch[coin] ?? (binancePrice ? binancePrice * usdIdrRate * 1.0045 : null);

        const indodaxUsd = indodaxIdr ? indodaxIdr / usdIdrRate : null;
        const tokocryptoUsd = tokocryptoUsdt ?? null;
        const rekuUsd = rekuIdr ? rekuIdr / usdIdrRate : null;
        const pintuUsd = pintuIdr ? pintuIdr / usdIdrRate : null;

        results[coin + 'usdt'] = {
          symbol: coin.toUpperCase(),

          binance: binancePrice,
          bybit: coincapData?.price ?? null,
          gateio: coingeckoData?.price ?? null,
          tokocrypto: tokocryptoUsd,
          indodax: indodaxUsd,
          reku: rekuUsd,
          pintu: pintuUsd,

          // Raw values for DB storage (tokocrypto in USDT, rest in IDR)
          tokocrypto_raw: tokocryptoBatch[coin] ?? null,
          indodax_raw: indodaxBatch[coin] ?? null,
          reku_raw: rekuBatch[coin] ?? null,
          pintu_raw: pintuBatch[coin] ?? null,

          binanceChange24h: binanceData?.change24h ?? null,
          bybitChange24h: coincapData?.change24h ?? null,
          gateioChange24h: coingeckoData?.change24h ?? null,

          binanceVolume24h: binanceData?.volume24h ?? null,
          bybitVolume24h: coincapData?.volume24h ?? null,
          gateioVolume24h: coingeckoData?.volume24h ?? null,

          bybitMarketCap: 0,
          gateioMarketCap: 0,

          usdIdrRate: usdIdrRate,

          timestamp: new Date().toISOString(),
        };

      });

      const successfulBinanceFetches = _.keys(binanceBatch).length;
      const successfulCoinCapFetches = _.keys(bybitBatch).length;
      const successfulCoinGeckoFetches = _.keys(gateioBatch).length;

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

// ─── Cache Accessors (for scanner and other consumers) ────────────────────────

/**
 * Returns the latest cached market data snapshot synchronously.
 * @returns {typeof latestMarketData}
 */
export const GetCachedMarketData = () => latestMarketData;

/**
 * Returns the latest cached USD/IDR rate synchronously.
 * @returns {number}
 */
export const GetCachedUSDIDR = () => cachedRate;
