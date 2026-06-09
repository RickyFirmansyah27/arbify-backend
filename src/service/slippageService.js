import {
  binanceClient,
  bybitClient,
  gateioClient,
  tokocryptoClient,
  indodaxClient,
  withRetry
} from '../infrastructure/config/axiosClient.js';
import { coinConfig } from '../infrastructure/config/coinConfig.js';
import { EXCHANGE_FEE, WITHDRAWAL_FEES_USD } from './scannerService.js';
import { GetCachedMarketData } from './aggregatorService.js';
import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('SlippageService');

// Fetch Binance depth
const fetchBinanceDepth = async (symbol, limit = 50) => {
  const res = await withRetry(() => binanceClient.get('/depth', { params: { symbol, limit } }));
  return {
    bids: (res.data.bids || []).map(b => [parseFloat(b[0]), parseFloat(b[1])]),
    asks: (res.data.asks || []).map(a => [parseFloat(a[0]), parseFloat(a[1])])
  };
};

// Fetch Bybit depth
const fetchBybitDepth = async (symbol, limit = 50) => {
  const res = await withRetry(() => bybitClient.get('/market/orderbook', { params: { category: 'spot', symbol, limit } }));
  const result = res.data?.result || {};
  return {
    bids: (result.b || []).map(b => [parseFloat(b[0]), parseFloat(b[1])]),
    asks: (result.a || []).map(a => [parseFloat(a[0]), parseFloat(a[1])])
  };
};

// Fetch Gate.io depth
const fetchGateioDepth = async (currency_pair, limit = 50) => {
  const res = await withRetry(() => gateioClient.get('/spot/order_book', { params: { currency_pair, limit } }));
  return {
    bids: (res.data.bids || []).map(b => [parseFloat(b[0]), parseFloat(b[1])]),
    asks: (res.data.asks || []).map(a => [parseFloat(a[0]), parseFloat(a[1])])
  };
};

// Fetch Tokocrypto depth
const fetchTokocryptoDepth = async (symbol, limit = 50) => {
  const res = await withRetry(() => tokocryptoClient.get('/api/v3/depth', { params: { symbol, limit } }));
  return {
    bids: (res.data.bids || []).map(b => [parseFloat(b[0]), parseFloat(b[1])]),
    asks: (res.data.asks || []).map(a => [parseFloat(a[0]), parseFloat(a[1])])
  };
};

// Fetch Indodax depth
const fetchIndodaxDepth = async (pair) => {
  const res = await withRetry(() => indodaxClient.get(`/depth/${pair}`));
  const buy = res.data?.buy || [];
  const sell = res.data?.sell || [];
  return {
    bids: buy.map(b => [parseFloat(b[0]), parseFloat(b[1])]),
    asks: sell.map(s => [parseFloat(s[0]), parseFloat(s[1])])
  };
};

export const fetchOrderBook = async (exchange, coin, usdIdrRate) => {
  const c = coin.toLowerCase();
  const config = coinConfig[c];
  if (!config && !['reku', 'pintu'].includes(exchange.toLowerCase())) {
    throw new Error(`Unsupported coin: ${coin}`);
  }

  try {
    switch (exchange.toLowerCase()) {
      case 'binance':
        return await fetchBinanceDepth(config.binance);
      case 'bybit':
        return await fetchBybitDepth(config.bybit);
      case 'gateio':
        return await fetchGateioDepth(config.gateio);
      case 'tokocrypto':
        return await fetchTokocryptoDepth(config.binance);
      case 'indodax': {
        const indodaxDepth = await fetchIndodaxDepth(`${c}_idr`);
        return {
          bids: indodaxDepth.bids.map(([p, q]) => [p / usdIdrRate, q]),
          asks: indodaxDepth.asks.map(([p, q]) => [p / usdIdrRate, q])
        };
      }
      case 'reku':
      case 'pintu':
      default: {
        // Mock orderbook around cached prices (OTC/low slippage simulation)
        const marketData = GetCachedMarketData() || {};
        const coinData = marketData[`${c}usdt`] || {};
        const spotPrice = coinData[exchange] || coinData.binance || 1.0;
        const bid = coinData[`${exchange}_bid`] || spotPrice * 0.9985;
        const ask = coinData[`${exchange}_ask`] || spotPrice * 1.0015;
        return {
          bids: Array.from({ length: 5 }, (_, i) => [bid * (1 - i * 0.001), 100000]),
          asks: Array.from({ length: 5 }, (_, i) => [ask * (1 + i * 0.001), 100000])
        };
      }
    }
  } catch (err) {
    log.error(`Failed to fetch orderbook for ${coin} on ${exchange}: ${err.message}`);
    return { bids: [], asks: [] };
  }
};

export const calculateSlippage = async (coin, buyExchange, sellExchange, capitalUsd, usdIdrRate) => {
  const buyBook = await fetchOrderBook(buyExchange, coin, usdIdrRate);
  const sellBook = await fetchOrderBook(sellExchange, coin, usdIdrRate);

  if (!buyBook.asks.length || !sellBook.bids.length) {
    return {
      success: false,
      message: 'Gagal mengambil data order book dari bursa. Coba lagi beberapa saat lagi.'
    };
  }

  let remainingBuyCapital = capitalUsd;
  let totalBoughtQty = 0;
  let totalSpentUsd = 0;
  let insufficientBuyDepth = false;

  // Simulate BUY (consume Asks)
  for (const [price, qty] of buyBook.asks) {
    const levelValueUsd = price * qty;
    if (remainingBuyCapital >= levelValueUsd) {
      totalBoughtQty += qty;
      totalSpentUsd += levelValueUsd;
      remainingBuyCapital -= levelValueUsd;
    } else {
      const partialQty = remainingBuyCapital / price;
      totalBoughtQty += partialQty;
      totalSpentUsd += remainingBuyCapital;
      remainingBuyCapital = 0;
      break;
    }
  }

  // If there's capital left, apply a penalty for running out of orderbook depth
  if (remainingBuyCapital > 0) {
    insufficientBuyDepth = true;
    const lastAskPrice = buyBook.asks[buyBook.asks.length - 1][0];
    const penaltyPrice = lastAskPrice * 1.05; // 5% penalty
    const penaltyQty = remainingBuyCapital / penaltyPrice;
    totalBoughtQty += penaltyQty;
    totalSpentUsd += remainingBuyCapital;
  }

  const avgBuyPrice = totalSpentUsd / totalBoughtQty;

  // Simulate SELL (consume Bids)
  let qtyToSell = totalBoughtQty;
  let totalReceivedUsd = 0;
  let insufficientSellDepth = false;

  for (const [price, qty] of sellBook.bids) {
    if (qtyToSell >= qty) {
      totalReceivedUsd += price * qty;
      qtyToSell -= qty;
    } else {
      totalReceivedUsd += price * qtyToSell;
      qtyToSell = 0;
      break;
    }
  }

  // If there's quantity left, apply a penalty for running out of orderbook depth
  if (qtyToSell > 0) {
    insufficientSellDepth = true;
    const lastBidPrice = sellBook.bids[sellBook.bids.length - 1][0];
    const penaltyPrice = lastBidPrice * 0.95; // 5% penalty
    totalReceivedUsd += penaltyPrice * qtyToSell;
  }

  const avgSellPrice = totalReceivedUsd / totalBoughtQty;

  // Calculate spreads
  const initialBuyPrice = buyBook.asks[0][0];
  const initialSellPrice = sellBook.bids[0][0];

  const spotSpreadPct = ((initialSellPrice - initialBuyPrice) / initialBuyPrice) * 100;
  const slippageSpreadPct = ((avgSellPrice - avgBuyPrice) / avgBuyPrice) * 100;

  // Calculate fees & tax
  const buyFeePct = EXCHANGE_FEE[buyExchange.toLowerCase()] ?? 0.001;
  const sellFeePct = EXCHANGE_FEE[sellExchange.toLowerCase()] ?? 0.001;

  const totalBuyFee = capitalUsd * buyFeePct;
  const grossProfitUsd = capitalUsd * (slippageSpreadPct / 100);
  const totalSellFee = (capitalUsd + grossProfitUsd) * sellFeePct;
  
  const idrBuySide = ['tokocrypto', 'indodax', 'reku', 'pintu'].includes(buyExchange.toLowerCase());
  const idrSellSide = ['tokocrypto', 'indodax', 'reku', 'pintu'].includes(sellExchange.toLowerCase());
  let taxCostUsd = 0;
  if (idrBuySide) taxCostUsd += capitalUsd * 0.0011;
  if (idrSellSide) taxCostUsd += (capitalUsd + grossProfitUsd) * 0.0021;

  // Transfer fees (on-chain + bi-fast)
  const cryptoFee = WITHDRAWAL_FEES_USD[coin.toLowerCase()] ?? 2.0;
  const isLocal = idrBuySide || idrSellSide;
  const bifastFee = isLocal ? (2500 / usdIdrRate) : 0;
  const transferFeeUsd = cryptoFee + bifastFee;

  const initialNetProfitUsd = (capitalUsd * (spotSpreadPct / 100)) - (capitalUsd * buyFeePct) - ((capitalUsd + (capitalUsd * (spotSpreadPct / 100))) * sellFeePct) - (idrBuySide ? capitalUsd * 0.0011 : 0) - (idrSellSide ? (capitalUsd + (capitalUsd * (spotSpreadPct / 100))) * 0.0021 : 0) - transferFeeUsd;
  const finalNetProfitUsd = grossProfitUsd - (totalBuyFee + totalSellFee) - taxCostUsd - transferFeeUsd;

  return {
    success: true,
    coin: coin.toUpperCase(),
    buyExchange: buyExchange.toUpperCase(),
    sellExchange: sellExchange.toUpperCase(),
    capitalUsd,
    initialBuyPrice,
    initialSellPrice,
    avgBuyPrice,
    avgSellPrice,
    spotSpreadPct: parseFloat(spotSpreadPct.toFixed(4)),
    slippageSpreadPct: parseFloat(slippageSpreadPct.toFixed(4)),
    initialNetProfitUsd: parseFloat(initialNetProfitUsd.toFixed(2)),
    finalNetProfitUsd: parseFloat(finalNetProfitUsd.toFixed(2)),
    initialNetProfitRp: Math.round(initialNetProfitUsd * usdIdrRate),
    finalNetProfitRp: Math.round(finalNetProfitUsd * usdIdrRate),
    slippageCostUsd: parseFloat((initialNetProfitUsd - finalNetProfitUsd).toFixed(2)),
    slippageCostRp: Math.round((initialNetProfitUsd - finalNetProfitUsd) * usdIdrRate),
    insufficientDepth: insufficientBuyDepth || insufficientSellDepth
  };
};
