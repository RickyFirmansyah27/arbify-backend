import { rekuClient, withRetry } from '../infrastructure/config/axiosClient.js';
import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('RekuService');

/**
 * Fetch all Reku coin prices in IDR.
 * @returns {Promise<object>}
 */
export const FetchRekuBatch = async () => {
  try {
    const response = await withRetry(
      () => rekuClient.get('/price'),
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Reku batch fetch tickers retrying | ${error.message}`);
        }
      }
    );

    const list = response.data;
    if (!Array.isArray(list)) {
      log.warn(`Invalid response format from Reku batch: expected array`);
      return {};
    }

    const out = {};
    list.forEach((item) => {
      if (item && item.cd && item.c) {
        const val = parseFloat(item.c);
        // Reku API hanya menyediakan satu harga (tidak ada bid/ask endpoint publik).
        // Estimasi spread orderbook ±0.15% (konservatif, typical untuk IDR exchange)
        // agar scanner dapat mendeteksi peluang yang melibatkan Reku secara realistis.
        const halfSpread = val * 0.0015;
        out[item.cd.toLowerCase()] = {
          price: val,
          bid:   val - halfSpread, // estimated best bid
          ask:   val + halfSpread  // estimated best ask
        };
      }
    });
    return out;
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Reku batch tickers | ${err.message}`);
  }
  return {};
};

/**
 * Fetch the price of a given coin from Reku (formerly Rekeningku) API in IDR.
 * @param {string} coin 
 * @returns {Promise<number|null>}
 */
export const FetchRekuPrice = async (coin) => {
  try {
    const prices = await FetchRekuBatch();
    return prices[coin.toLowerCase()]?.price ?? null;
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Reku price for ${coin} | ${err.message}`);
  }
  return null;
};
