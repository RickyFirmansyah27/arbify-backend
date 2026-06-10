import { Logger } from '../../../infrastructure/logger/index.js';
import { GetCachedMarketData, GetCachedUSDIDR } from '../../../infrastructure/services/aggregatorService.js';
import _ from 'lodash';

const log = Logger.with('Scanner');

// ─── Fee & Tax Configuration ──────────────────────────────────────────────────

/**
 * Per-exchange trading fee rates (maker/taker).
 * @type {Record<string, number>}
 */
export const EXCHANGE_FEE = {
  binance: 0.001,
  bybit: 0.001,
  gateio: 0.002,
  tokocrypto: 0.001,
  indodax: 0.003,
  reku: 0.002,
  pintu: 0.0029,
};

/** PMK-68 Indonesian crypto tax applied on LOCAL IDR exchanges */
const IDR_TAX_BUY_RATE = 0.0011;
const IDR_TAX_SELL_RATE = 0.0021;

/** BI-FAST interbank transfer fee in IDR (for fiat withdrawal) */
const BIFAST_FEE_IDR = 2500;

export const WITHDRAWAL_FEES_USD = {
  btc:   15.0,
  eth:    6.0,
  bnb:    0.3,
  sol:    0.02,
  xrp:    0.1,
  ada:    0.5,
  doge:   0.5,
  avax:   0.5,
  dot:    0.15,
  trx:    0.8,
  ltc:    0.5,
  bch:    0.8,
  near:   0.1,
  link:   2.0,
  uni:    4.0,
  shib:   2.5,
  atom:   0.3,
  aave:   4.0,
  crv:    3.0,
  mkr:    5.0,
  snx:    3.0,
  ldo:    2.5,
  arb:    0.5,
  op:     0.5,
  grt:    1.5,
  axs:    0.5,
  sand:   2.0,
  mana:   2.0,
  chz:    1.0,
  ape:    2.0,
  gala:   1.5,
  imx:    0.5,
  flow:   0.3,
  sui:    0.05,
  apt:    0.05,
  tia:    0.05,
  sei:    0.1,
  inj:    0.2,
  wld:    1.0,
  rune:   0.8,
  fil:    0.2,
  theta:  1.0,
  algo:   0.2,
  vet:    3.0,
  stx:    0.5,
  rndr:   1.5,
  egld:   0.1,
  eos:    0.5,
  ftm:    0.2,
  jasmy:  1.5,
  usdt:   1.5,
};
const DEFAULT_WITHDRAWAL_FEE_USD = 2.0;

const IDR_EXCHANGES = new Set(['tokocrypto', 'indodax', 'reku', 'pintu']);

const AFFILIATE_LINKS = {
  binance: 'https://accounts.binance.com/register?ref=ARBIFY',
  bybit: 'https://www.bybit.com/register?affi=ARBIFY',
  gateio: 'https://www.gate.io/signup?aff=ARBIFY',
  tokocrypto: 'https://www.tokocrypto.com/account/signup?ref=ARBIFYID',
  indodax: 'https://indodax.com/ref/ArbifyIndo/1',
  reku: 'https://reku.id/ref/arbify',
  pintu: 'https://pintu.co.id/referral/ARBIFY',
};

let scannerCache = null;

const opportunityHistory = new Map();
const detectionTimestamps = new Map();
const lastKnownSpreads = new Map();

const getStandardDeviation = (array) => {
  const n = array.length;
  if (n <= 1) {
    return 0;
  }
  const mean = array.reduce((a, b) => a + b, 0) / n;
  return Math.sqrt(array.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / n);
};

const getLiquidityInfo = (coin) => {
  const c = coin.toLowerCase();
  if (['btc', 'eth', 'sol'].includes(c)) {
    return { score: 20, level: 'HIGH' };
  }
  if (['ada', 'dot', 'xrp', 'doge', 'avax', 'link', 'ltc', 'near', 'bch', 'uni', 'matic', 'pol'].includes(c)) {
    return { score: 15, level: 'MEDIUM' };
  }
  return { score: 8, level: 'LOW' };
};

const calcSmartScore = (op, now) => {
  const key = `${op.coin.toLowerCase()}-${op.buyExchange}-${op.sellExchange}`;

  const netProfitComponent = Math.min(30, Math.max(0, (op.netProfitPct / 2.0) * 30));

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

  const liqInfo = getLiquidityInfo(op.coin);
  const liquidityComponent = liqInfo.score;

  const routeComponent = op.isLocalRoute ? 15 : 10;

  if (!detectionTimestamps.has(key)) {
    detectionTimestamps.set(key, now);
  }
  const ageSeconds = (now - detectionTimestamps.get(key)) / 1000;
  const timeComponent = Math.max(1, 10 - Math.floor(ageSeconds / 10));

  const rawScore = Math.round(netProfitComponent + stabilityComponent + liquidityComponent + routeComponent + timeComponent);

  const score = op.isProfitable
    ? Math.min(100, Math.max(0, rawScore))
    : Math.min(49, Math.max(0, rawScore));

  let scoreCategory = 'WEAK';
  if (score >= 80) {
    scoreCategory = 'EXCELLENT';
  }
  if (score >= 60 && score < 80) {
    scoreCategory = 'GOOD';
  }
  if (score >= 40 && score < 60) {
    scoreCategory = 'FAIR';
  }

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

const getTradeUrl = (exchange, coin) => {
  if (!coin) {
    return AFFILIATE_LINKS[exchange] ?? '#';
  }
  const c = coin.toUpperCase();
  switch (exchange.toLowerCase()) {
    case 'reku':
      return `https://reku.id/trade/${c}-IDR`;
    case 'bybit':
      return `https://www.bybit.com/en/trade/spot/${c}/USDT`;
    case 'binance':
      return `https://www.binance.com/en/trade/${c}_USDT`;
    case 'pintu':
      return `https://pintu.co.id/pro/id/trade/${c}_IDR`;
    case 'tokocrypto':
      return `https://www.tokocrypto.com/en/trade/${c}_USDT`;
    case 'indodax':
      return `https://indodax.com/trade/${c}IDR`;
    case 'gateio':
      return `https://www.gate.com/trade/${c}_USDT`;
    default:
      return AFFILIATE_LINKS[exchange] ?? '#';
  }
};

const calcPairProfit = (coin, buyExchange, buyPriceUSD, sellExchange, sellPriceUSD, usdIdrRate, capitalUSD = 10000) => {
  const isLocalRoute = IDR_EXCHANGES.has(buyExchange) || IDR_EXCHANGES.has(sellExchange);

  const buyFeePct = EXCHANGE_FEE[buyExchange] ?? 0.001;
  const sellFeePct = EXCHANGE_FEE[sellExchange] ?? 0.001;

  const grossSpreadPct = buyPriceUSD > 0
    ? ((sellPriceUSD - buyPriceUSD) / buyPriceUSD) * 100
    : 0;

  const buyFeeUSD = capitalUSD * buyFeePct;
  const grossProfitUSD = capitalUSD * (grossSpreadPct / 100);
  const sellFeeUSD = (capitalUSD + grossProfitUSD) * sellFeePct;
  const totalFeeUSD = buyFeeUSD + sellFeeUSD;

  const idrBuySide = IDR_EXCHANGES.has(buyExchange);
  const idrSellSide = IDR_EXCHANGES.has(sellExchange);
  
  let taxUSD = 0;
  if (idrBuySide) {
    taxUSD += capitalUSD * IDR_TAX_BUY_RATE;
  }
  if (idrSellSide) {
    taxUSD += (capitalUSD + grossProfitUSD) * IDR_TAX_SELL_RATE;
  }

  const cryptoWithdrawalFeeUSD = WITHDRAWAL_FEES_USD[coin.toLowerCase()] ?? DEFAULT_WITHDRAWAL_FEE_USD;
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
    buyAffiliateUrl: getTradeUrl(buyExchange, coin),
    sellAffiliateUrl: getTradeUrl(sellExchange, coin),
    timestamp: Date.now(),
  };
};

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
      const buyPrice = coinData[`${buyEx}_ask`] ?? coinData[buyEx];
      if (!buyPrice || buyPrice <= 0) {
        return;
      }

      _.forEach(EXCHANGES, (sellEx) => {
        if (buyEx === sellEx) {
          return;
        }
        
        const sellPrice = coinData[`${sellEx}_bid`] ?? coinData[sellEx];
        if (!sellPrice || sellPrice <= 0) {
          return;
        }

        const opportunity = calcPairProfit(
          coin,
          buyEx,
          buyPrice,
          sellEx,
          sellPrice,
          usdIdrRate
        );

        if (Math.abs(opportunity.grossSpreadPct) > 0.001) {
          const key = `${coin.toLowerCase()}-${buyEx}-${sellEx}`;
          activeKeys.add(key);

          const scoreData = calcSmartScore(opportunity, scanTimestamp);
          Object.assign(opportunity, scoreData);

          const prevSpread = lastKnownSpreads.get(key);
          const spreadDelta = prevSpread !== undefined
            ? Math.abs(opportunity.netProfitPct - prevSpread)
            : Infinity;
          if (spreadDelta > 0.05) {
            detectionTimestamps.set(key, scanTimestamp);
          }
          lastKnownSpreads.set(key, opportunity.netProfitPct);

          matrix.push(opportunity);
        }
      });
    });
  });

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

  const sorted = _.orderBy(matrix, ['score', 'netProfitPct'], ['desc', 'desc']);

  const topOpportunities = _.filter(sorted, 'isProfitable').slice(0, 20);

  const result = {
    matrix: sorted,
    topOpportunities,
    scanTimestamp,
  };

  scannerCache = result;
  return result;
};

export const GetCachedScan = () => {
  return scannerCache;
};

export const GetOpportunitiesForCoin = (coin) => {
  if (!scannerCache) {
    return [];
  }
  return _.filter(scannerCache.topOpportunities, (op) => {
    return op.coin === coin;
  });
};

export const StartSpreadScanner = () => {
  log.info('Starting Spread Matrix Scanner (interval: 5s)...');

  const runScan = async () => {
    try {
      const result = await RunSpreadScan();

      if (result.topOpportunities.length === 0) {
        log.debug(`Scanner tick: ${result.matrix.length} pairs scanned | No profitable opportunities at this moment.`);
        return;
      }
      const best = result.topOpportunities[0];
      log.debug(
        `Scanner tick: ${result.matrix.length} pairs scanned | ` +
        `Top: ${best.symbol} [${best.buyExchange}→${best.sellExchange}] ` +
        `Net: ${best.netProfitPct.toFixed(3)}%`
      );
    } catch (err) {
      const e = /** @type {any} */ (err);
      log.error(`Spread scanner error: ${e.message}`);
    }
  };

  if (process.env.NODE_ENV !== 'test') {
    runScan();
    setInterval(runScan, 5000);
  }
};
