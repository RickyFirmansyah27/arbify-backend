import { Logger } from '../helper/logger.js';
import { GetCachedMarketData, GetCachedUSDIDR } from './aggregatorService.js';
import { GetRules } from './dbService.js';
import { TriggerAlert } from './telegramService.js';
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

/** PMK-68 Indonesian crypto tax (PPh 0.10% + PPN 0.11%) applied on LOCAL IDR exchanges */
const IDR_TAX_RATE = 0.0021;

/** BI-FAST interbank transfer fee in IDR */
const BIFAST_FEE_IDR = 2500;

/** Estimated on-chain USDT transfer fee (TRON TRC-20 network) */
const NETWORK_FEE_USDT = 1.5;

/** Exchanges denominated in IDR (Indonesian Rupiah) */
const IDR_EXCHANGES = new Set(['tokocrypto', 'indodax', 'reku', 'pintu']);

/** Affiliate referral links per exchange */
const AFFILIATE_LINKS = {
  binance: 'https://accounts.binance.com/register?ref=QRYPTOID',
  bybit: 'https://www.bybit.com/invite?ref=QRYPTOID',
  gateio: 'https://www.gate.io/signup/QRYPTOID',
  tokocrypto: 'https://www.tokocrypto.com/account/signup?ref=QRYPTOID',
  indodax: 'https://indodax.com/ref/QRYPTO',
  reku: 'https://reku.id/referral/QRYPTOID',
  pintu: 'https://pintu.co.id/referral?ref=QRYPTOID',
};

// ─── In-Memory Cache ──────────────────────────────────────────────────────────

/** @type {{ matrix: ArbitrageOpportunity[], scanTimestamp: number, topOpportunities: ArbitrageOpportunity[] } | null} */
let scannerCache = null;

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
  const sellFeeUSD = capitalUSD * sellFeePct;
  const totalFeeUSD = buyFeeUSD + sellFeeUSD;

  // Tax: applied only when local IDR exchange is in route
  const taxUSD = isLocalRoute ? capitalUSD * IDR_TAX_RATE * 2 : 0;

  // Transfer fee (network or BI-FAST)
  const transferFeeUSD = isLocalRoute ? BIFAST_FEE_IDR / usdIdrRate : NETWORK_FEE_USDT;

  const grossProfitUSD = capitalUSD * (grossSpreadPct / 100);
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

  _.forEach(marketData, (coinData, symbolKey) => {
    const coin = symbolKey.replace('usdt', '');

    _.forEach(EXCHANGES, (buyEx) => {
      const buyPrice = coinData[buyEx];
      if (!buyPrice || buyPrice <= 0) return;

      _.forEach(EXCHANGES, (sellEx) => {
        if (buyEx === sellEx) return; // skip same-exchange
        const sellPrice = coinData[sellEx];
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
          matrix.push(opportunity);
        }
      });
    });
  });

  // Sort by net profit descending
  const sorted = _.orderBy(matrix, 'netProfitPct', 'desc');

  // Top profitable opportunities
  const topOpportunities = _.filter(sorted, 'isProfitable').slice(0, 20);

  const result = {
    matrix: sorted,
    topOpportunities,
    scanTimestamp: Date.now(),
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

// In-memory store for alert cooldowns (ruleId -> timestamp)
const alertCooldowns = new Map();
const ALERT_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes cooldown

export const EvaluateLiveRules = async (scan) => {
  try {
    const rules = await GetRules();
    const activeRules = rules.filter(r => r.is_active === 1);
    if (activeRules.length === 0) return;

    const now = Date.now();

    for (const rule of activeRules) {
      // Cooldown check
      const lastAlert = alertCooldowns.get(rule.id) || 0;
      if (now - lastAlert < ALERT_COOLDOWN_MS) continue;

      if (rule.rule_type === 'SPREAD_ABOVE') {
        // Find match in scanned matrix
        const match = scan.matrix.find(
          (op) => op.coin === rule.symbol.toLowerCase() && op.grossSpreadPct >= rule.threshold
        );

        if (match) {
          const formatAlertPrice = (exchange, priceDisplay, currency) => {
            if (currency === 'IDR') {
              return `Rp ${Math.round(priceDisplay).toLocaleString('id-ID')}`;
            }
            return `$${priceDisplay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          };

          const msg = `Spread arbitrase terdeteksi pada <b>${rule.symbol.toUpperCase()}</b>!\n` +
                      `Beli di: <b>${match.buyExchange.toUpperCase()}</b> (${formatAlertPrice(match.buyExchange, match.buyPriceDisplay, match.buyCurrency)})\n` +
                      `Jual di: <b>${match.sellExchange.toUpperCase()}</b> (${formatAlertPrice(match.sellExchange, match.sellPriceDisplay, match.sellCurrency)})\n` +
                      `Spread Kotor: <b>${match.grossSpreadPct}%</b>\n` +
                      `Estimasi Net Profit: <b>${match.netProfitPct.toFixed(3)}%</b> (Rp ${match.netProfitRp.toLocaleString('id-ID')})\n\n` +
                      `Threshold alert Anda: ${rule.threshold}%`;

          const success = await TriggerAlert(rule.user_id, msg);
          if (success) {
            alertCooldowns.set(rule.id, now);
          }
        }
      }
    }
  } catch (err) {
    log.error(`EvaluateLiveRules error: ${err.message}`);
  }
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
      
      // Evaluate active user alerts on each scan
      EvaluateLiveRules(result).catch((err) => {
        log.error(`Live rules evaluation failed: ${err.message}`);
      });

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
