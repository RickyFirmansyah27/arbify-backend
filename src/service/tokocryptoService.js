import { tokocryptoClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('TokocryptoService');

/**
 * Fetch all Tokocrypto coin prices in USDT.
 * @returns {Promise<object>}
 */
export const FetchTokocryptoBatch = async () => {
  try {
    const response = await withRetry(
      () => tokocryptoClient.get('/market/price'),
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Tokocrypto batch fetch tickers retrying | ${error.message}`);
        }
      }
    );

    const list = response.data?.data;
    if (!Array.isArray(list)) {
      log.warn(`Invalid response format from Tokocrypto batch`);
      return {};
    }

    const out = {};
    list.forEach((item) => {
      if (item && item.symbol && item.price) {
        // e.g. symbol is "BTC_USDT", extract "btc"
        const coin = item.symbol.split('_')[0].toLowerCase();
        out[coin] = parseFloat(item.price);
      }
    });
    return out;
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Tokocrypto batch tickers | ${err.message}`);
  }
  return {};
};

/**
 * Fetch Tokocrypto price for a specific coin in USDT.
 * @param {string} coin 
 * @returns {Promise<number|null>}
 */
export const FetchTokocryptoPrice = async (coin) => {
  try {
    const prices = await FetchTokocryptoBatch();
    return prices[coin.toLowerCase()] ?? null;
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Tokocrypto price for ${coin} | ${err.message}`);
  }
  return null;
};
