import axios from 'axios';
import { Logger } from '../helper/logger.js';

const log = Logger.with('FundingService');

// In-memory cache for funding rates
let fundingCache = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

// Safe fetch helper with retry/fallback
const fetchRatesFromBinance = async () => {
  try {
    const res = await axios.get('https://fapi.binance.com/fapi/v1/premiumIndex', { timeout: 8000 });
    if (Array.isArray(res.data)) {
      return res.data.map(item => ({
        symbol: item.symbol.toUpperCase(),
        fundingRate: parseFloat(item.lastFundingRate || 0)
      }));
    }
  } catch (err) {
    log.warn(`Binance premium index fetch failed: ${err.message}`);
  }
  return [];
};

const fetchRatesFromBybit = async () => {
  try {
    const res = await axios.get('https://api.bybit.com/v5/market/tickers?category=linear', { timeout: 8000 });
    const list = res.data?.result?.list;
    if (Array.isArray(list)) {
      return list.map(item => ({
        symbol: item.symbol.toUpperCase(),
        fundingRate: parseFloat(item.fundingRate || 0)
      }));
    }
  } catch (err) {
    log.warn(`Bybit tickers fetch failed: ${err.message}`);
  }
  return [];
};

export const GetFundingRates = async () => {
  const now = Date.now();
  if (fundingCache && (now - lastFetchTime < CACHE_TTL_MS)) {
    return fundingCache;
  }

  log.info('Fetching live funding rates from Binance & Bybit...');
  const [binanceData, bybitData] = await Promise.all([
    fetchRatesFromBinance(),
    fetchRatesFromBybit()
  ]);

  const merged = {};

  // Process Binance
  binanceData.forEach(item => {
    if (item.symbol.endsWith('USDT')) {
      const coin = item.symbol.replace('USDT', '').toLowerCase();
      merged[coin] = {
        coin: coin.toUpperCase(),
        binance: {
          rate: item.fundingRate,
          apy: parseFloat((item.fundingRate * 3 * 365 * 100).toFixed(2))
        }
      };
    }
  });

  // Process Bybit
  bybitData.forEach(item => {
    if (item.symbol.endsWith('USDT')) {
      const coin = item.symbol.replace('USDT', '').toLowerCase();
      if (!merged[coin]) {
        merged[coin] = { coin: coin.toUpperCase() };
      }
      merged[coin].bybit = {
        rate: item.fundingRate,
        apy: parseFloat((item.fundingRate * 3 * 365 * 100).toFixed(2))
      };
    }
  });

  // Filter only top major coins to keep output clean and payload small
  const allowedCoins = new Set(['btc', 'eth', 'sol', 'xrp', 'ada', 'doge', 'avax', 'dot', 'link', 'trx', 'ltc', 'near', 'bch', 'uni', 'sui', 'bnb']);
  const finalRates = Object.entries(merged)
    .filter(([coin]) => allowedCoins.has(coin))
    .map(([, data]) => ({
      coin: data.coin,
      binanceRate: data.binance?.rate ?? null,
      binanceApy: data.binance?.apy ?? null,
      bybitRate: data.bybit?.rate ?? null,
      bybitApy: data.bybit?.apy ?? null,
    }));

  fundingCache = finalRates;
  lastFetchTime = now;
  return finalRates;
};
