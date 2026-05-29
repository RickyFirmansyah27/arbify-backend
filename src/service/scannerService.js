import { Logger } from '../helper/logger.js';
import { GetCachedMarketData, GetCachedUSDIDR } from './aggregatorService.js';
import _ from 'lodash';

const log = Logger.with('Scanner');

// ─── Fee & Tax Configuration ──────────────────────────────────────────────────

/**
 * Per-exchange trading fee rates (maker/taker).
 * @type {Record<string, number>}
 */
const EXCHANGE_FEE = {
  binance: 0.001,     // 0.10%
  bybit: 0.001,       // 0.10%
  gateio: 0.002,      // 0.20%
  tokocrypto: 0.001,  // 0.10%
  indodax: 0.003,     // 0.30%
  reku: 0.002,        // 0.20%
  pintu: 0.0029,      // 0.29%
};

/** PMK-68 Indonesian crypto tax applied on LOCAL IDR exchanges */
const IDR_TAX_BUY_RATE = 0.0011;  // PPN 0.11%
const IDR_TAX_SELL_RATE = 0.0021; // PPh 0.10% + PPN 0.11%

/** BI-FAST interbank transfer fee in IDR (for fiat withdrawal) */
const BIFAST_FEE_IDR = 2500;

/** Estimated on-chain transfer fee per coin in USD */
const WITHDRAWAL_FEES_USD = {
  btc: 15.0,
  eth: 6.0,
  sol: 0.02,
  xrp: 0.1,
  ada: 0.5,
  doge: 0.5,
  shib: 2.0,
  avax: 0.5,
  dot: 1.0,
  link: 2.0,
  trx: 1.0,
  ltc: 0.5,
  near: 0.2,
  bch: 1.0,
  uni: 4.0,
  arb: 0.5,
  op: 0.5,
  wld: 0.5,
  sui: 0.1,
  bnb: 0.5,
  usdt: 1.5,
};
const DEFAULT_WITHDRAWAL_FEE_USD = 2.0;

/** Exchanges denominated in IDR (Indonesian Rupiah) */
const IDR_EXCHANGES = new Set(['tokocrypto', 'indodax', 'reku', 'pintu']);

/**
 * Direct exchange registration links.
 * NOTE: Affiliate ref codes belum terdaftar — link ini mengarah ke halaman daftar biasa.
 * Update dengan ref code resmi setelah pendaftaran affiliate di masing-masing bursa.
 */
const AFFILIATE_LINKS = {
  binance: 'https://accounts.binance.com/register?ref=ARBIFY',
  bybit: 'https://www.bybit.com/register?affi=ARBIFY',
  gateio: 'https://www.gate.io/signup?aff=ARBIFY',
  tokocrypto: 'https://www.tokocrypto.com/account/signup?ref=ARBIFYID',
  indodax: 'https://indodax.com/ref/ArbifyIndo/1',
  reku: 'https://reku.id/ref/arbify',
  pintu: 'https://pintu.co.id/referral/ARBIFY',
};

// ─── In-Memory Cache ──────────────────────────────────────────────────────────

/** @type {{ matrix: ArbitrageOpportunity[], scanTimestamp: number, topOpportunities: ArbitrageOpportunity[] } | null} */
let scannerCache = null;

/** Rolling buffer for last 3 spreads per pair key */
const opportunityHistory = new Map();

/** First detection timestamp per pair key */
const detectionTimestamps = new Map();

/** Last known netProfitPct per pair key — used to reset timestamp on significant spread change */
const lastKnownSpreads = new Map();

/**
 * Calculate standard deviation of an array.
 * @param {number[]} array
 * @returns {number}
 */
const getStandardDeviation = (array) => {
  const n = array.length;
  if (n <= 1) return 0;
  const mean = array.reduce((a, b) => a + b, 0) / n;
  return Math.sqrt(array.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / n);
};

/**
 * Determine liquidity tier weight and label for a coin.
 * @param {string} coin
 * @returns {{ score: number, level: string }}
 */
const getLiquidityInfo = (coin) => {
  const c = coin.toLowerCase();
  if (['btc', 'eth', 'sol'].includes(c)) {
    return { score: 20, level: 'HIGH' };
  }
  if (['ada', 'dot', 'xrp', 'doge', 'avax', 'link', 'ltc', 'trx', 'shib', 'matic', 'pol'].includes(c)) {
    return { score: 15, level: 'MEDIUM' };
  }
  return { score: 8, level: 'LOW' };
};

/**
 * Calculate the Smart Opportunity Score (0-100) for a pair.
 * @param {any} op
 * @param {number} now
 * @returns {any}
 */
const calcSmartScore = (op, now) => {
  const key = `${op.coin.toLowerCase()}-${op.buyExchange}-${op.sellExchange}`;

  // 1. netProfitPct component (0-30)
  const netProfitComponent = Math.min(30, Math.max(0, (op.netProfitPct / 2.0) * 30));

  // 2. spreadStability component (0-25)
  let history = opportunityHistory.get(key);
  if (!history) {
    history = [];
    opportunityHistory.set(key, history);
  }
  history.push(op.netProfitPct);
  if (history.length > 3) {
    history.shift();
  }
  const stdDev = getStandardDeviation(history);
  const stabilityComponent = Math.max(0, 25 - (stdDev * 50));

  // 3. liquidityConfidence component (0-20)
  const liqInfo = getLiquidityInfo(op.coin);
  const liquidityComponent = liqInfo.score;

  // 4. routeType component (0-15)
  const routeComponent = op.isLocalRoute ? 15 : 10;

  // 5. timeSinceDetect component (0-10)
  if (!detectionTimestamps.has(key)) {
    detectionTimestamps.set(key, now);
  }
  const ageSeconds = (now - detectionTimestamps.get(key)) / 1000;
  const timeComponent = Math.max(1, 10 - Math.floor(ageSeconds / 10));

  const totalScore = Math.round(netProfitComponent + stabilityComponent + liquidityComponent + routeComponent + timeComponent);
  const score = Math.min(100, Math.max(0, totalScore));

  let scoreCategory = 'WEAK';
  if (score >= 80) scoreCategory = 'EXCELLENT';
  else if (score >= 60) scoreCategory = 'GOOD';
  else if (score >= 40) scoreCategory = 'FAIR';

  return {
    score,
    scoreCategory,
    liquidityLevel: liqInfo.level,
    ageSeconds: Math.round(ageSeconds),
    scoreBreakdown: {
      netProfit: Math.round(netProfitComponent),
      stability: Math.round(stabilityComponent),
      liquidity: Math.round(liquidityComponent),
      route: Math.round(routeComponent),
      time: Math.round(timeComponent)
    }
  };
};

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * @typedef {object} ArbitrageOpportunity
 * @property {string} coin
 * @property {string} symbol
 * @property {string} buyExchange
 * @property {number} buyPriceUSD
 * @property {number} buyPriceDisplay
 * @property {string} buyCurrency
 * @property {string} sellExchange
 * @property {number} sellPriceUSD
 * @property {number} sellPriceDisplay
 * @property {string} sellCurrency
 * @property {number} grossSpreadPct
 * @property {number} buyFeePct
 * @property {number} sellFeePct
 * @property {number} taxCost
 * @property {number} transferFeeUSD
 * @property {number} netProfitPct
 * @property {number} netProfitUSD
 * @property {number} netProfitRp
 * @property {boolean} isProfitable
 * @property {boolean} isLocalRoute
 * @property {string} buyAffiliateUrl
 * @property {string} sellAffiliateUrl
 * @property {number} timestamp
 */

// ─── Core Calculation ─────────────────────────────────────────────────────────

/**
 * Calculate net arbitrage profit for a single buy→sell pair.
 * @param {string} coin
 * @param {string} buyExchange
 * @param {number} buyPriceUSD
 * @param {string} sellExchange
 * @param {number} sellPriceUSD
 * @param {number} usdIdrRate
 * @param {number} capitalUSD
 * @returns {ArbitrageOpportunity}
 */
const calcPairProfit = (coin, buyExchange, buyPriceUSD, sellExchange, sellPriceUSD, usdIdrRate, capitalUSD = 10000) => {
  const isLocalRoute = IDR_EXCHANGES.has(buyExchange) || IDR_EXCHANGES.has(sellExchange);

  const buyFeePct = EXCHANGE_FEE[buyExchange] ?? 0.001;
  const sellFeePct = EXCHANGE_FEE[sellExchange] ?? 0.001;

  const grossSpreadPct = buyPriceUSD > 0
    ? ((sellPriceUSD - buyPriceUSD) / buyPriceUSD) * 100
    : 0;

  // Fees in USD equivalent
  const buyFeeUSD = capitalUSD * buyFeePct;
  
  const grossProfitUSD = capitalUSD * (grossSpreadPct / 100);
  
  // Sell fee is based on the value of the asset when sold
  const sellFeeUSD = (capitalUSD + grossProfitUSD) * sellFeePct;
  const totalFeeUSD = buyFeeUSD + sellFeeUSD;

  // Tax: PMK-68 charges are per-transaction at the IDR exchange side.
  // If buying at IDR exchange: PPN 0.11% on buy side.
  // If selling at IDR exchange: PPh 0.10% + PPN 0.11% on sell side.
  const idrBuySide = IDR_EXCHANGES.has(buyExchange);
  const idrSellSide = IDR_EXCHANGES.has(sellExchange);
  
  let taxUSD = 0;
  if (idrBuySide) {
    taxUSD += capitalUSD * IDR_TAX_BUY_RATE;
  }
  if (idrSellSide) {
    taxUSD += (capitalUSD + grossProfitUSD) * IDR_TAX_SELL_RATE;
  }

  // Transfer fee: crypto network withdrawal fee is ALWAYS required to move assets
  const cryptoWithdrawalFeeUSD = WITHDRAWAL_FEES_USD[coin.toLowerCase()] ?? DEFAULT_WITHDRAWAL_FEE_USD;
  
  // If the route involves local exchanges, we also add the BI-FAST fiat withdrawal fee
  // as part of the total round-trip closing cost.
  const bifastFeeUSD = isLocalRoute ? (BIFAST_FEE_IDR / usdIdrRate) : 0;
  
  const transferFeeUSD = cryptoWithdrawalFeeUSD + bifastFeeUSD;

  const netProfitUSD = grossProfitUSD - totalFeeUSD - taxUSD - transferFeeUSD;
  const netProfitPct = capitalUSD > 0 ? (netProfitUSD / capitalUSD) * 100 : 0;
  const netProfitRp = netProfitUSD * usdIdrRate;

  return {
    coin,
    symbol: coin.toUpperCase() + '/USDT',
    buyExchange,
    buyPriceUSD,
    // Pre-converted display price: IDR for local exchanges, USD for global
    buyPriceDisplay: IDR_EXCHANGES.has(buyExchange) ? buyPriceUSD * usdIdrRate : buyPriceUSD,
    buyCurrency: IDR_EXCHANGES.has(buyExchange) ? 'IDR' : 'USDT',
    sellExchange,
    sellPriceUSD,
    sellPriceDisplay: IDR_EXCHANGES.has(sellExchange) ? sellPriceUSD * usdIdrRate : sellPriceUSD,
    sellCurrency: IDR_EXCHANGES.has(sellExchange) ? 'IDR' : 'USDT',
    grossSpreadPct: parseFloat(grossSpreadPct.toFixed(4)),
    buyFeePct,
    sellFeePct,
    taxCost: parseFloat(taxUSD.toFixed(4)),
    transferFeeUSD: parseFloat(transferFeeUSD.toFixed(4)),
    netProfitPct: parseFloat(netProfitPct.toFixed(4)),
    netProfitUSD: parseFloat(netProfitUSD.toFixed(4)),
    netProfitRp: Math.round(netProfitRp),
    isProfitable: netProfitPct > 0,
    isLocalRoute,
    buyAffiliateUrl: AFFILIATE_LINKS[buyExchange] ?? '#',
    sellAffiliateUrl: AFFILIATE_LINKS[sellExchange] ?? '#',
    timestamp: Date.now(),
  };
};

// ─── Scanner Engine ───────────────────────────────────────────────────────────

/**
 * Run a full NxN spread matrix scan across all exchanges and coins.
 * Reads from the aggregator's in-memory cache — zero additional HTTP requests.
 * @returns {Promise<{ matrix: ArbitrageOpportunity[], topOpportunities: ArbitrageOpportunity[], scanTimestamp: number }>}
 */
export const RunSpreadScan = async () => {
  const marketData = GetCachedMarketData();
  const usdIdrRate = GetCachedUSDIDR();

  if (!marketData) {
    log.warn('Scanner: No cached market data available yet, skipping scan.');
    return { matrix: [], topOpportunities: [], scanTimestamp: Date.now() };
  }

  const EXCHANGES = ['binance', 'bybit', 'gateio', 'tokocrypto', 'indodax', 'reku', 'pintu'];
  const matrix = [];
  const activeKeys = new Set();
  const scanTimestamp = Date.now();

  _.forEach(marketData, (coinData, symbolKey) => {
    const coin = symbolKey.replace('usdt', '');

    _.forEach(EXCHANGES, (buyEx) => {
      // Executable Buy side: Buy at the Best Ask (lowest ask offer)
      const buyPrice = coinData[`${buyEx}_ask`] ?? coinData[buyEx];
      if (!buyPrice || buyPrice <= 0) return;

      _.forEach(EXCHANGES, (sellEx) => {
        if (buyEx === sellEx) return; // skip same-exchange
        
        // Executable Sell side: Sell at the Best Bid (highest buy offer)
        const sellPrice = coinData[`${sellEx}_bid`] ?? coinData[sellEx];
        if (!sellPrice || sellPrice <= 0) return;

        const opportunity = calcPairProfit(
          coin,
          buyEx,
          buyPrice,
          sellEx,
          sellPrice,
          usdIdrRate
        );

        // Only include pairs where gross spread is at least minimally detectable
        if (Math.abs(opportunity.grossSpreadPct) > 0.001) {
          const key = `${coin.toLowerCase()}-${buyEx}-${sellEx}`;
          activeKeys.add(key);

          const scoreData = calcSmartScore(opportunity, scanTimestamp);
          Object.assign(opportunity, scoreData);

          // SMART FRESHNESS FILTER: Reset age timer saat spread berubah signifikan (>0.05%).
          // Ini mencegah pair profitable menghilang dari matrix hanya karena usianya > 2 menit.
          // Pair tetap ditampilkan selama spread-nya masih terdeteksi dari data sumber.
          const prevSpread = lastKnownSpreads.get(key);
          const spreadDelta = prevSpread !== undefined
            ? Math.abs(opportunity.netProfitPct - prevSpread)
            : Infinity;
          if (spreadDelta > 0.05) {
            // Spread berubah signifikan — reset detection timestamp agar ageSeconds fresh
            detectionTimestamps.set(key, scanTimestamp);
          }
          lastKnownSpreads.set(key, opportunity.netProfitPct);

          matrix.push(opportunity);
        }
      });
    });
  });

  // Cleanup inactive keys to prevent memory leaks
  for (const key of opportunityHistory.keys()) {
    if (!activeKeys.has(key)) {
      opportunityHistory.delete(key);
    }
  }
  for (const key of detectionTimestamps.keys()) {
    if (!activeKeys.has(key)) {
      detectionTimestamps.delete(key);
    }
  }
  for (const key of lastKnownSpreads.keys()) {
    if (!activeKeys.has(key)) {
      lastKnownSpreads.delete(key);
    }
  }

  // Sort by score descending, with netProfitPct as a tie-breaker
  const sorted = _.orderBy(matrix, ['score', 'netProfitPct'], ['desc', 'desc']);

  // Top profitable opportunities
  const topOpportunities = _.filter(sorted, 'isProfitable').slice(0, 20);

  const result = {
    matrix: sorted,
    topOpportunities,
    scanTimestamp,
  };

  scannerCache = result;
  return result;
};

/**
 * Get the latest cached scan result (no re-scan).
 * @returns {typeof scannerCache}
 */
export const GetCachedScan = () => scannerCache;

/**
 * Get top profitable opportunities for a specific coin.
 * @param {string} coin - Lowercase coin symbol (e.g. 'btc')
 * @returns {ArbitrageOpportunity[]}
 */
export const GetOpportunitiesForCoin = (coin) => {
  if (!scannerCache) return [];
  return _.filter(scannerCache.topOpportunities, (op) => op.coin === coin);
};

/**
 * Start the periodic spread scanner.
 * Runs every 5 seconds, reads from in-memory cache — zero HTTP load.
 */
export const StartSpreadScanner = () => {
  log.info('Starting Spread Matrix Scanner (interval: 5s)...');

  const runScan = async () => {
    try {
      const result = await RunSpreadScan();

      if (result.topOpportunities.length > 0) {
        const best = result.topOpportunities[0];
        log.debug(
          `Scanner tick: ${result.matrix.length} pairs scanned | ` +
          `Top: ${best.symbol} [${best.buyExchange}→${best.sellExchange}] ` +
          `Net: ${best.netProfitPct.toFixed(3)}%`
        );
      } else {
        log.debug(`Scanner tick: ${result.matrix.length} pairs scanned | No profitable opportunities at this moment.`);
      }
    } catch (err) {
      const e = /** @type {any} */ (err);
      log.error(`Spread scanner error: ${e.message}`);
    }
  };

  // Run immediately then every 5 seconds
  runScan();
  setInterval(runScan, 5000);
};
