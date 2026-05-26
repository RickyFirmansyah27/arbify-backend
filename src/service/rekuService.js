import { rekuClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';
import _ from 'lodash';

const log = Logger.with('RekuService');

/**
 * Fetch the price of a given coin from Reku (formerly Rekeningku) API in IDR.
 * @param {string} coin 
 * @returns {Promise<number|null>}
 */
export const FetchRekuPrice = async (coin) => {
  try {
    const response = await withRetry(
      () => rekuClient.get('/price'),
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Reku fetch price list retrying | ${error.message}`);
        }
      }
    );

    const list = /** @type {any} */ (response.data);
    if (!Array.isArray(list)) {
      log.warn(`Invalid response format from Reku: expected array but got ${typeof list}`);
      return null;
    }

    const coinLower = coin.toLowerCase();
    const item = _.find(list, { cd: coinLower });
    
    if (item && item.c) {
      return parseFloat(item.c);
    }
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Reku price for ${coin} | ${err.message}`);
  }
  return null;
};
