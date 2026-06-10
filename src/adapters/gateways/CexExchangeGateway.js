import { binanceClient, bybitClient, exchangeRateClient, withRetry } from '../../infrastructure/config/axiosClient.js';
import { Logger } from '../../infrastructure/logger/index.js';
import { coinConfig, COIN_KEYS } from '../../infrastructure/config/coinConfig.js';
import { FetchGateioBatch } from './Cex/GateioGateway.js';
import { FetchTokocryptoBatch } from './Cex/TokocryptoGateway.js';
import { FetchIndodaxBatch } from './Cex/IndodaxGateway.js';
import { FetchRekuBatch } from './Cex/RekuGateway.js';
import { FetchPintuBatch } from './Cex/PintuGateway.js';

const log = Logger.with('CexExchangeGateway');

let cachedRate = 16200;
let lastRateFetch = 0;

const FetchUSDIDR = async () => {
  const now = Date.now();
  if (now - lastRateFetch < 3600000) {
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

export class CexExchangeGateway {
  static getCachedUsdIdr() {
    return cachedRate;
  }

  static async fetchUsdIdr() {
    return FetchUSDIDR();
  }

  static async fetchBinanceBatch() {
    try {
      const [bookRes, statsRes] = await Promise.all([
        withRetry(
          () => binanceClient.get('/ticker/bookTicker'),
          {
            maxRetries: 3,
            baseDelayMs: 1000,
            onRetry: (error) => {
              log.debug(`Binance bookTicker fetch retrying | ${error.message}`);
            }
          }
        ),
        withRetry(
          () => binanceClient.get('/ticker/24hr'),
          {
            maxRetries: 3,
            baseDelayMs: 1000,
            onRetry: (error) => {
              log.debug(`Binance 24hr ticker fetch retrying | ${error.message}`);
            }
          }
        ).catch(() => ({ data: [] }))
      ]);

      const bookList  = Array.isArray(bookRes.data)  ? bookRes.data  : [];
      const statsList = Array.isArray(statsRes.data) ? statsRes.data : [];

      // O(1) Map lookup instead of O(n) _.find() per coin
      const bookMap  = new Map(bookList.map((t) => [t.symbol, t]));
      const statsMap = new Map(statsList.map((t) => [t.symbol, t]));

      const out = {};
      COIN_KEYS.forEach(coin => {
        const binanceSymbol = coinConfig[coin].binance;
        const book  = bookMap.get(binanceSymbol);
        const stats = statsMap.get(binanceSymbol);

        if (book && book.bidPrice && book.askPrice) {
          const bid  = parseFloat(book.bidPrice);
          const ask  = parseFloat(book.askPrice);
          const mid  = (bid + ask) / 2;
          out[coin] = {
            price:     mid,
            bid:       bid,
            ask:       ask,
            change24h: stats ? parseFloat(stats.priceChangePercent) : 0,
            volume24h: stats ? parseFloat(stats.quoteVolume)        : 0,
            marketCap: null
          };
        }
      });

      log.debug(`Binance bookTicker: fetched ${Object.keys(out).length}/${COIN_KEYS.length} coins with live bid/ask`);
      return out;
    } catch (error) {
      log.warn(`Failed to fetch Binance bookTicker | ${error.message}`);
    }
    return {};
  }

  static async fetchBybitBatch() {
    try {
      const response = await withRetry(
        () => {
          return bybitClient.get('/market/tickers', {
            params: { category: 'spot' }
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

      // O(1) Map lookup instead of O(n) _.find() per coin
      const tickerMap = new Map(list.map((t) => [t.symbol, t]));

      const out = {};
      COIN_KEYS.forEach((coin) => {
        const bybitSymbol = coinConfig[coin].bybit;
        const ticker = tickerMap.get(bybitSymbol);
        if (ticker?.lastPrice) {
          const last = parseFloat(ticker.lastPrice);
          const prev = parseFloat(ticker.prevPrice24h);
          const changePercent = prev > 0 ? ((last - prev) / prev) * 100 : 0;

          out[coin] = {
            price: last,
            bid:   parseFloat(ticker.bid1Price ?? last),
            ask:   parseFloat(ticker.ask1Price ?? last),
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
  }

  static async fetchGateioBatch() {
    return FetchGateioBatch();
  }

  static async fetchTokocryptoBatch() {
    return FetchTokocryptoBatch();
  }

  static async fetchIndodaxBatch() {
    return FetchIndodaxBatch();
  }

  static async fetchRekuBatch() {
    return FetchRekuBatch();
  }

  static async fetchPintuBatch() {
    return FetchPintuBatch();
  }
}
