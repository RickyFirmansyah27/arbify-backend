import { tokocryptoClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('TokocryptoService');

/**
 * Fetch Tokocrypto price for a specific coin in USDT (USD equivalent).
 * @param {string} coin 
 * @returns {Promise<number|null>}
 */
export const FetchTokocryptoPrice = async (coin) => {
  try {
    const symbol = `${coin.toUpperCase()}_USDT`;
    const response = await withRetry(
      () => tokocryptoClient.get('/market/price', { params: { symbol } }),
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Tokocrypto fetch price retrying for ${coin} | ${error.message}`);
        }
      }
    );

    const data = /** @type {any} */ (response.data);
    const price = data?.data?.price;
    if (price) {
      return parseFloat(price);
    }
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Tokocrypto price for ${coin} | ${err.message}`);
  }
  return null;
};
