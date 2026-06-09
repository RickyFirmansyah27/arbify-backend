import axios from 'axios';
import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('FundingService');

// In-memory cache for funding rates
let fundingCache = null;
let lastFetchTime = 0;
let isFetching = false;

// BUG #4 FIX: Naikkan cache TTL dari 10 menit ke 1 jam.
// Funding rate Binance/Bybit/Gate.io hanya berubah setiap 8 jam (sesuai settlement interval).
// Cache 10 menit sebelumnya terlalu agresif — cold-fetch setiap 10 menit berpotensi timeout.
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 jam

// Safe fetch helper with retry/fallback
const fetchRatesFromBinance = async () => {
  try {
    const res = await axios.get('https://fapi.binance.com/fapi/v1/premiumIndex', { timeout: 8000 });
    if (Array.isArray(res.data)) {
      return res.data.map(item => ({
        symbol: item.symbol.toUpperCase(),
        fundingRate: parseFloat(item.lastFundingRate || 0),
        markPrice: parseFloat(item.markPrice || 0),
        indexPrice: parseFloat(item.indexPrice || 0)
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
        fundingRate: parseFloat(item.fundingRate || 0),
        markPrice: parseFloat(item.markPrice || item.lastPrice || 0),
        indexPrice: parseFloat(item.indexPrice || item.lastPrice || 0)
      }));
    }
  } catch (err) {
    log.warn(`Bybit tickers fetch failed: ${err.message}`);
  }
  return [];
};

// BUG #5 FIX: Tambahkan Gate.io sebagai sumber funding rate ketiga.
// Endpoint: GET https://api.gateio.ws/api/v4/futures/usdt/tickers
// Field yang dipakai: funding_rate (current rate per interval 8 jam)
const fetchRatesFromGateio = async () => {
  try {
    const res = await axios.get('https://api.gateio.ws/api/v4/futures/usdt/tickers', { timeout: 8000 });
    if (Array.isArray(res.data)) {
      return res.data
        .filter(item => item.contract && item.funding_rate !== undefined)
        .map(item => ({
          // Gate.io format: "BTC_USDT" → convert ke "BTCUSDT" agar konsisten
          symbol: item.contract.replace('_', '').toUpperCase(),
          fundingRate: parseFloat(item.funding_rate || 0),
          markPrice: parseFloat(item.mark_price || item.last_price || 0),
          indexPrice: parseFloat(item.index_price || item.last_price || 0)
        }));
    }
  } catch (err) {
    log.warn(`Gate.io futures tickers fetch failed: ${err.message}`);
  }
  return [];
};

export const GetFundingRates = async () => {
  const now = Date.now();

  // Stale-While-Revalidate: Return cache jika ada (walaupun stale) sambil trigger fetch baru di background
  if (fundingCache && (now - lastFetchTime < CACHE_TTL_MS)) {
    return fundingCache;
  }

  // Jika cache stale tapi fetch sudah berjalan (concurrent request), return cache lama
  if (isFetching && fundingCache) {
    log.debug('Funding rates fetch in progress, returning stale cache.');
    return fundingCache;
  }

  isFetching = true;
  log.info('Fetching live funding rates from Binance, Bybit & Gate.io...');

  try {
    const [binanceData, bybitData, gateioData] = await Promise.all([
      fetchRatesFromBinance(),
      fetchRatesFromBybit(),
      fetchRatesFromGateio()
    ]);

    const merged = {};

    // Process Binance
    binanceData.forEach(item => {
      if (item.symbol.endsWith('USDT')) {
        const coin = item.symbol.replace('USDT', '').toLowerCase();
        const mark = item.markPrice;
        const idx = item.indexPrice;
        const basis = idx > 0 ? ((mark - idx) / idx) * 100 : 0;
        merged[coin] = {
          coin: coin.toUpperCase(),
          binance: {
            rate: item.fundingRate,
            apy: parseFloat((item.fundingRate * 3 * 365 * 100).toFixed(2)),
            spot: idx,
            futures: mark,
            basis: parseFloat(basis.toFixed(4))
          }
        };
      }
    });

    // Process Bybit
    bybitData.forEach(item => {
      if (item.symbol.endsWith('USDT')) {
        const coin = item.symbol.replace('USDT', '').toLowerCase();
        const mark = item.markPrice;
        const idx = item.indexPrice;
        const basis = idx > 0 ? ((mark - idx) / idx) * 100 : 0;
        if (!merged[coin]) merged[coin] = { coin: coin.toUpperCase() };
        merged[coin].bybit = {
          rate: item.fundingRate,
          apy: parseFloat((item.fundingRate * 3 * 365 * 100).toFixed(2)),
          spot: idx,
          futures: mark,
          basis: parseFloat(basis.toFixed(4))
        };
      }
    });

    // BUG #5 FIX: Process Gate.io
    gateioData.forEach(item => {
      if (item.symbol.endsWith('USDT')) {
        const coin = item.symbol.replace('USDT', '').toLowerCase();
        const mark = item.markPrice;
        const idx = item.indexPrice;
        const basis = idx > 0 ? ((mark - idx) / idx) * 100 : 0;
        if (!merged[coin]) merged[coin] = { coin: coin.toUpperCase() };
        merged[coin].gateio = {
          rate: item.fundingRate,
          apy: parseFloat((item.fundingRate * 3 * 365 * 100).toFixed(2)),
          spot: idx,
          futures: mark,
          basis: parseFloat(basis.toFixed(4))
        };
      }
    });

    // Filter only top major coins to keep output clean and payload small
    const allowedCoins = new Set(['btc', 'eth', 'sol', 'xrp', 'ada', 'doge', 'avax', 'dot', 'link', 'trx', 'ltc', 'near', 'bch', 'uni', 'sui', 'bnb']);
    const finalRates = Object.entries(merged)
      .filter(([coin]) => allowedCoins.has(coin))
      .map(([, data]) => {
        const binanceApy = data.binance?.apy ?? null;
        const bybitApy   = data.bybit?.apy   ?? null;
        const gateioApy  = data.gateio?.apy  ?? null;

        // APY spread antar exchange: selisih max - min (hanya jika ≥ 2 exchange tersedia)
        const availableApys = [binanceApy, bybitApy, gateioApy].filter(v => v !== null);
        const spreadApy = availableApys.length >= 2
          ? parseFloat((Math.max(...availableApys) - Math.min(...availableApys)).toFixed(2))
          : null;

        // Exchange dengan APY tertinggi (optimal untuk posisi short / terima funding)
        const apyMap = { binance: binanceApy, bybit: bybitApy, gateio: gateioApy };
        const bestExchange = availableApys.length > 0
          ? Object.entries(apyMap).filter(([, v]) => v !== null).reduce((a, b) => a[1] >= b[1] ? a : b)[0]
          : null;

        return {
          coin: data.coin,
          binanceRate: data.binance?.rate ?? null,
          binanceApy,
          binanceSpot: data.binance?.spot ?? null,
          binanceFutures: data.binance?.futures ?? null,
          binanceBasis: data.binance?.basis ?? null,
          bybitRate: data.bybit?.rate ?? null,
          bybitApy,
          bybitSpot: data.bybit?.spot ?? null,
          bybitFutures: data.bybit?.futures ?? null,
          bybitBasis: data.bybit?.basis ?? null,
          gateioRate: data.gateio?.rate ?? null,
          gateioApy,
          gateioSpot: data.gateio?.spot ?? null,
          gateioFutures: data.gateio?.futures ?? null,
          gateioBasis: data.gateio?.basis ?? null,
          spreadApy,    // selisih APY max-min antar exchange (peluang arbitrase cross-exchange)
          bestExchange  // exchange dengan APY tertinggi untuk short futures
        };
      });

    fundingCache = finalRates;
    lastFetchTime = now;
    log.info(`Funding rates cached: ${finalRates.length} coins | Binance: ${binanceData.length} | Bybit: ${bybitData.length} | Gate.io: ${gateioData.length}`);
    return finalRates;

  } catch (err) {
    log.error(`GetFundingRates failed: ${err.message}`);
    return fundingCache ?? []; // return stale cache daripada error ke client
  } finally {
    isFetching = false;
  }
};


