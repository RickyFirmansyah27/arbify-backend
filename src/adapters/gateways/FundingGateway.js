import axios from 'axios';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { Logger } from '../../infrastructure/logger/index.js';

const log = Logger.with('FundingGateway');

const proxyUrl = process.env.PROXY_URL ? process.env.PROXY_URL.trim().replace(/[\r\n]/g, '') : '';
const httpsAgent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;

let fundingCache = null;
let lastFetchTime = 0;
let isFetching = false;

const CACHE_TTL_MS = 60 * 60 * 1000;

const fetchRatesFromBinance = async () => {
  try {
    const config = { timeout: 8000 };
    if (httpsAgent) {
      config.httpsAgent = httpsAgent;
      config.proxy = false;
    }
    const res = await axios.get('https://fapi.binance.com/fapi/v1/premiumIndex', config);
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

const fetchRatesFromGateio = async () => {
  try {
    const res = await axios.get('https://api.gateio.ws/api/v4/futures/usdt/tickers', { timeout: 8000 });
    if (Array.isArray(res.data)) {
      return res.data
        .filter(item => item.contract && item.funding_rate !== undefined)
        .map(item => ({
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

  if (fundingCache && (now - lastFetchTime < CACHE_TTL_MS)) {
    return fundingCache;
  }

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

    bybitData.forEach(item => {
      if (item.symbol.endsWith('USDT')) {
        const coin = item.symbol.replace('USDT', '').toLowerCase();
        const mark = item.markPrice;
        const idx = item.indexPrice;
        const basis = idx > 0 ? ((mark - idx) / idx) * 100 : 0;
        if (!merged[coin]) {
          merged[coin] = { coin: coin.toUpperCase() };
        }
        merged[coin].bybit = {
          rate: item.fundingRate,
          apy: parseFloat((item.fundingRate * 3 * 365 * 100).toFixed(2)),
          spot: idx,
          futures: mark,
          basis: parseFloat(basis.toFixed(4))
        };
      }
    });

    gateioData.forEach(item => {
      if (item.symbol.endsWith('USDT')) {
        const coin = item.symbol.replace('USDT', '').toLowerCase();
        const mark = item.markPrice;
        const idx = item.indexPrice;
        const basis = idx > 0 ? ((mark - idx) / idx) * 100 : 0;
        if (!merged[coin]) {
          merged[coin] = { coin: coin.toUpperCase() };
        }
        merged[coin].gateio = {
          rate: item.fundingRate,
          apy: parseFloat((item.fundingRate * 3 * 365 * 100).toFixed(2)),
          spot: idx,
          futures: mark,
          basis: parseFloat(basis.toFixed(4))
        };
      }
    });

    const allowedCoins = new Set(['btc', 'eth', 'sol', 'xrp', 'ada', 'doge', 'avax', 'dot', 'link', 'trx', 'ltc', 'near', 'bch', 'uni', 'sui', 'bnb']);
    const finalRates = Object.entries(merged)
      .filter(([coin]) => allowedCoins.has(coin))
      .map(([, data]) => {
        const binanceApy = data.binance?.apy ?? null;
        const bybitApy   = data.bybit?.apy   ?? null;
        const gateioApy  = data.gateio?.apy  ?? null;

        const availableApys = [binanceApy, bybitApy, gateioApy].filter(v => v !== null);
        const spreadApy = availableApys.length >= 2
          ? parseFloat((Math.max(...availableApys) - Math.min(...availableApys)).toFixed(2))
          : null;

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
          spreadApy,
          bestExchange
        };
      });

    fundingCache = finalRates;
    lastFetchTime = now;
    log.info(`Funding rates cached: ${finalRates.length} coins | Binance: ${binanceData.length} | Bybit: ${bybitData.length} | Gate.io: ${gateioData.length}`);
    return finalRates;

  } catch (err) {
    log.error(`GetFundingRates failed: ${err.message}`);
    return fundingCache ?? [];
  } finally {
    isFetching = false;
  }
};
