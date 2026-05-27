import { binanceClient, bybitClient, exchangeRateClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';
import { FetchGateioBatch } from './gateioService.js';
import { FetchTokocryptoBatch } from './tokocryptoService.js';
import { FetchIndodaxBatch } from './indodaxService.js';
import { FetchRekuBatch } from './rekuService.js';
import { FetchPintuBatch } from './pintuService.js';
import _ from 'lodash';

const log = Logger.with('Aggregator');

/**
 * Coin configuration — verified symbols per exchange.
 *
 * ⚠️ EXCHANGE AVAILABILITY NOTES:
 * - Bybit: SPOT perpetual linear pairs — most USDT-margined coins available
 * - Gate.io: SPOT tickers format = COIN_USDT (verified)
 * - Tokocrypto: USDT pairs (mirrors Binance listing, not all coins)
 * - Indodax: IDR pairs — not all coins listed (e.g. FLOW, EGLD, etc. not available)
 * - Reku: IDR pairs — smaller selection than Indodax
 * - Pintu: IDR pairs — selection limited to major + selected altcoins (NO MATIC/POL)
 *
 * Coins unavailable on a local IDR exchange return null from the batch fetch.
 * The aggregator then uses no fallback (null) so the scanner correctly skips
 * those pairs instead of showing phantom spreads from fabricated prices.
 */
const coinConfig = {
  btc:   { binance: 'BTCUSDT',   bybit: 'BTCUSDT',   gateio: 'BTC_USDT'   },
  eth:   { binance: 'ETHUSDT',   bybit: 'ETHUSDT',   gateio: 'ETH_USDT'   },
  bnb:   { binance: 'BNBUSDT',   bybit: 'BNBUSDT',   gateio: 'BNB_USDT'   },
  sol:   { binance: 'SOLUSDT',   bybit: 'SOLUSDT',   gateio: 'SOL_USDT'   },
  xrp:   { binance: 'XRPUSDT',   bybit: 'XRPUSDT',   gateio: 'XRP_USDT'   },
  ada:   { binance: 'ADAUSDT',   bybit: 'ADAUSDT',   gateio: 'ADA_USDT'   },
  doge:  { binance: 'DOGEUSDT',  bybit: 'DOGEUSDT',  gateio: 'DOGE_USDT'  },
  shib:  { binance: 'SHIBUSDT',  bybit: 'SHIBUSDT',  gateio: 'SHIB_USDT'  },
  avax:  { binance: 'AVAXUSDT',  bybit: 'AVAXUSDT',  gateio: 'AVAX_USDT'  },
  dot:   { binance: 'DOTUSDT',   bybit: 'DOTUSDT',   gateio: 'DOT_USDT'   },
  link:  { binance: 'LINKUSDT',  bybit: 'LINKUSDT',  gateio: 'LINK_USDT'  },
  trx:   { binance: 'TRXUSDT',   bybit: 'TRXUSDT',   gateio: 'TRX_USDT'   },
  ltc:   { binance: 'LTCUSDT',   bybit: 'LTCUSDT',   gateio: 'LTC_USDT'   },
  near:  { binance: 'NEARUSDT',  bybit: 'NEARUSDT',  gateio: 'NEAR_USDT'  },
  bch:   { binance: 'BCHUSDT',   bybit: 'BCHUSDT',   gateio: 'BCH_USDT'   },
  uni:   { binance: 'UNIUSDT',   bybit: 'UNIUSDT',   gateio: 'UNI_USDT'   },
  apt:   { binance: 'APTUSDT',   bybit: 'APTUSDT',   gateio: 'APT_USDT'   },
  fil:   { binance: 'FILUSDT',   bybit: 'FILUSDT',   gateio: 'FIL_USDT'   },
  atom:  { binance: 'ATOMUSDT',  bybit: 'ATOMUSDT',  gateio: 'ATOM_USDT'  },
  vet:   { binance: 'VETUSDT',   bybit: 'VETUSDT',   gateio: 'VET_USDT'   },
  ldo:   { binance: 'LDOUSDT',   bybit: 'LDOUSDT',   gateio: 'LDO_USDT'   },
  arb:   { binance: 'ARBUSDT',   bybit: 'ARBUSDT',   gateio: 'ARB_USDT'   },
  op:    { binance: 'OPUSDT',    bybit: 'OPUSDT',    gateio: 'OP_USDT'    },
  grt:   { binance: 'GRTUSDT',   bybit: 'GRTUSDT',   gateio: 'GRT_USDT'   },
  algo:  { binance: 'ALGOUSDT',  bybit: 'ALGOUSDT',  gateio: 'ALGO_USDT'  },
  imx:   { binance: 'IMXUSDT',   bybit: 'IMXUSDT',   gateio: 'IMX_USDT'   },
  stx:   { binance: 'STXUSDT',   bybit: 'STXUSDT',   gateio: 'STX_USDT'   },
  rndr:  { binance: 'RNDRUSDT',  bybit: 'RNDRUSDT',  gateio: 'RNDR_USDT'  },
  inj:   { binance: 'INJUSDT',   bybit: 'INJUSDT',   gateio: 'INJ_USDT'   },
  theta: { binance: 'THETAUSDT', bybit: 'THETAUSDT', gateio: 'THETA_USDT' },
  egld:  { binance: 'EGLDUSDT',  bybit: 'EGLDUSDT',  gateio: 'EGLD_USDT'  },
  flow:  { binance: 'FLOWUSDT',  bybit: 'FLOWUSDT',  gateio: 'FLOW_USDT'  },
  axs:   { binance: 'AXSUSDT',   bybit: 'AXSUSDT',   gateio: 'AXS_USDT'   },
  // FIXED: Gate.io uses standard COIN_USDT format — previous names were wrong
  sand:  { binance: 'SANDUSDT',  bybit: 'SANDUSDT',  gateio: 'SAND_USDT'  },
  mana:  { binance: 'MANAUSDT',  bybit: 'MANAUSDT',  gateio: 'MANA_USDT'  },
  chz:   { binance: 'CHZUSDT',   bybit: 'CHZUSDT',   gateio: 'CHZ_USDT'   },
  ape:   { binance: 'APEUSDT',   bybit: 'APEUSDT',   gateio: 'APE_USDT'   },
  aave:  { binance: 'AAVEUSDT',  bybit: 'AAVEUSDT',  gateio: 'AAVE_USDT'  },
  crv:   { binance: 'CRVUSDT',   bybit: 'CRVUSDT',   gateio: 'CRV_USDT'   },
  mkr:   { binance: 'MKRUSDT',   bybit: 'MKRUSDT',   gateio: 'MKR_USDT'   },
  snx:   { binance: 'SNXUSDT',   bybit: 'SNXUSDT',   gateio: 'SNX_USDT'   },
  rune:  { binance: 'RUNEUSDT',  bybit: 'RUNEUSDT',  gateio: 'RUNE_USDT'  },
  wld:   { binance: 'WLDUSDT',   bybit: 'WLDUSDT',   gateio: 'WLD_USDT'   },
  sui:   { binance: 'SUIUSDT',   bybit: 'SUIUSDT',   gateio: 'SUI_USDT'   },
  tia:   { binance: 'TIAUSDT',   bybit: 'TIAUSDT',   gateio: 'TIA_USDT'   },
  sei:   { binance: 'SEIUSDT',   bybit: 'SEIUSDT',   gateio: 'SEI_USDT'   },
  jasmy: { binance: 'JASMYUSDT', bybit: 'JASMYUSDT', gateio: 'JASMY_USDT' },
  gala:  { binance: 'GALAUSDT',  bybit: 'GALAUSDT',  gateio: 'GALA_USDT'  },
  ftm:   { binance: 'FTMUSDT',   bybit: 'FTMUSDT',   gateio: 'FTM_USDT'   },
  eos:   { binance: 'EOSUSDT',   bybit: 'EOSUSDT',   gateio: 'EOS_USDT'   },
};

// NOTE: MATIC removed — rebranded to POL on most exchanges, symbol inconsistency causes phantom data.
// Indodax/Pintu list it as MATIC (IDR) but Bybit/Binance use POL. Excluded to avoid fake spreads.

const COIN_KEYS = _.keys(coinConfig);

let cachedRate = 16200; // Updated fallback — more accurate for May 2026
let lastRateFetch = 0;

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
  bybit: 'UP',
  gateio: 'UP',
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
        const bybitData   = bybitBatch[coin]   ?? null;
        const gateioData  = gateioBatch[coin]  ?? null;

        const binancePrice = binanceData?.price ?? null;

        // ─── IDR Exchange Prices ───────────────────────────────────────────────
        // IMPORTANT: Only use real fetched data — NO synthetic fallback.
        // If an exchange doesn't list this coin, the price will be null.
        // The scanner will correctly skip null prices so no phantom spreads appear.
        const tokocryptoUsdt = tokocryptoBatch[coin] ?? null; // USDT
        const indodaxIdr     = indodaxBatch[coin]    ?? null; // IDR
        const rekuIdr        = rekuBatch[coin]        ?? null; // IDR
        const pintuIdr       = pintuBatch[coin]       ?? null; // IDR

        // Convert IDR prices to USD for unified comparison in scanner
        const indodaxUsd    = (indodaxIdr && usdIdrRate > 0) ? indodaxIdr / usdIdrRate : null;
        const tokocryptoUsd = tokocryptoUsdt ?? null;
        const rekuUsd       = (rekuIdr && usdIdrRate > 0)    ? rekuIdr / usdIdrRate    : null;
        const pintuUsd      = (pintuIdr && usdIdrRate > 0)   ? pintuIdr / usdIdrRate   : null;

        results[coin + 'usdt'] = {
          symbol: coin.toUpperCase(),

          binance:    binancePrice,
          bybit:      bybitData?.price ?? null,
          gateio:     gateioData?.price ?? null,
          tokocrypto: tokocryptoUsd,
          indodax:    indodaxUsd,
          reku:       rekuUsd,
          pintu:      pintuUsd,

          // Raw values for DB storage (tokocrypto in USDT, rest in IDR)
          tokocrypto_raw: tokocryptoBatch[coin] ?? null,
          indodax_raw:    indodaxBatch[coin]    ?? null,
          reku_raw:       rekuBatch[coin]        ?? null,
          pintu_raw:      pintuBatch[coin]       ?? null,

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

      const binanceStatus = successfulBinanceFetches > 0 ? 'UP' : 'DOWN';
      const bybitStatus   = successfulBybitFetches   > 0 ? 'UP' : 'DOWN';
      const gateioStatus  = successfulGateioFetches  > 0 ? 'UP' : 'DOWN';

      let status = 'UP';
      if (binanceStatus === 'DOWN' || bybitStatus === 'DOWN' || gateioStatus === 'DOWN') {
        status = 'DEGRADED';
      }
      if (binanceStatus === 'DOWN' && bybitStatus === 'DOWN' && gateioStatus === 'DOWN') {
        status = 'DOWN';
      }

      latestHealthStatus = {
        binance: binanceStatus,
        bybit: bybitStatus,
        gateio: gateioStatus,
        status
      };

      log.info(`Market data refreshed | Binance: ${successfulBinanceFetches}/${coins.length} | Bybit: ${successfulBybitFetches}/${coins.length} | Gate.io: ${successfulGateioFetches}/${coins.length}`);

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

/**
 * Returns the latest cached USD/IDR rate synchronously.
 * @returns {number}
 */
export const GetCachedUSDIDR = () => cachedRate;
