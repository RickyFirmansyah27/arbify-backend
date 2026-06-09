import { tokocryptoClient, withRetry } from '../../../infrastructure/config/axiosClient.js';
import { Logger } from '../../../infrastructure/logger/index.js';
import { coinConfig, COIN_KEYS } from '../../../infrastructure/config/coinConfig.js';

const log = Logger.with('TokocryptoGateway');

const binanceSymbolToCoin = {};
COIN_KEYS.forEach((coin) => {
  binanceSymbolToCoin[coinConfig[coin].binance] = coin;
});

export const FetchTokocryptoBatch = async () => {
  try {
    const response = await withRetry(
      () => {
        return tokocryptoClient.get('/api/v3/ticker/bookTicker');
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Tokocrypto batch fetch tickers retrying | ${error.message}`);
        }
      }
    );

    const list = response.data;
    if (!Array.isArray(list)) {
      log.warn(`Invalid response format from Tokocrypto batch: expected array`);
      return {};
    }

    const out = {};
    list.forEach((item) => {
      if (item && item.symbol && item.bidPrice && item.askPrice) {
        const coin = binanceSymbolToCoin[item.symbol];
        if (coin) {
          const bid = parseFloat(item.bidPrice);
          const ask = parseFloat(item.askPrice);
          out[coin] = {
            price: (bid + ask) / 2,
            bid,
            ask
          };
        }
      }
    });
    return out;
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Tokocrypto batch tickers | ${err.message}`);
  }
  return {};
};

export const FetchTokocryptoPrice = async (coin) => {
  try {
    const prices = await FetchTokocryptoBatch();
    return prices[coin.toLowerCase()]?.price ?? null;
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Tokocrypto price for ${coin} | ${err.message}`);
  }
  return null;
};
