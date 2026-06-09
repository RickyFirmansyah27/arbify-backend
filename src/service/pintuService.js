import { pintuClient, withRetry } from '../infrastructure/config/axiosClient.js';
import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('PintuService');

/**
 * Fetch all Pintu coin prices in IDR.
 * @returns {Promise<object>}
 */
export const FetchPintuBatch = async () => {
  try {
    const response = await withRetry(
      () => pintuClient.get('/trade/price-changes'),
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Pintu batch fetch tickers retrying | ${error.message}`);
        }
      }
    );

    const payload = response.data?.payload;
    if (!Array.isArray(payload)) {
      log.warn(`Invalid response format from Pintu batch: payload is not an array`);
      return {};
    }

    const out = {};
    payload.forEach((item) => {
      if (item && item.pair && item.latestPrice && item.pair.toLowerCase().endsWith('/idr')) {
        // e.g. pair adalah "btc/idr", extract "btc"
        const coin = item.pair.split('/')[0].toLowerCase();
        const val = parseFloat(item.latestPrice);
        // Pintu API hanya menyediakan latestPrice (tidak ada bid/ask endpoint publik).
        // Estimasi spread orderbook ±0.15% (konservatif, typical untuk IDR exchange)
        // agar scanner dapat mendeteksi peluang yang melibatkan Pintu secara realistis.
        const halfSpread = val * 0.0015;
        out[coin] = {
          price: val,
          bid:   val - halfSpread, // estimated best bid
          ask:   val + halfSpread  // estimated best ask
        };
      }
    });
    return out;
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Pintu batch tickers | ${err.message}`);
  }
  return {};
};

/**
 * Fetch the price of a given coin from Pintu API in IDR.
 * @param {string} coin 
 * @returns {Promise<number|null>}
 */
export const FetchPintuPrice = async (coin) => {
  try {
    const prices = await FetchPintuBatch();
    return prices[coin.toLowerCase()]?.price ?? null;
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Pintu price for ${coin} | ${err.message}`);
  }
  return null;
};
