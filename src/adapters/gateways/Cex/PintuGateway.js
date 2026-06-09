import { pintuClient, withRetry } from '../../../infrastructure/config/axiosClient.js';
import { Logger } from '../../../infrastructure/logger/index.js';

const log = Logger.with('PintuGateway');

export const FetchPintuBatch = async () => {
  try {
    const response = await withRetry(
      () => {
        return pintuClient.get('/trade/price-changes');
      },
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
        const coin = item.pair.split('/')[0].toLowerCase();
        const val = parseFloat(item.latestPrice);
        const halfSpread = val * 0.0015;
        out[coin] = {
          price: val,
          bid:   val - halfSpread,
          ask:   val + halfSpread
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
