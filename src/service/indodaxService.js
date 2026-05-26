import { indodaxClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('IndodaxService');

/**
 * Fetch Indodax price for a specific coin in IDR.
 * @param {string} coin 
 * @returns {Promise<number|null>}
 */
export const FetchIndodaxPrice = async (coin) => {
  try {
    const response = await withRetry(
      () => indodaxClient.get(`/ticker/${coin.toLowerCase()}_idr`),
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Indodax fetch price retrying for ${coin} | ${error.message}`);
        }
      }
    );

    const data = /** @type {any} */ (response.data);
    const last = data?.ticker?.last;
    if (last) {
      return parseFloat(last);
    }
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Indodax price for ${coin} | ${err.message}`);
  }
  return null;
};
