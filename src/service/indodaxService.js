import { indodaxClient, withRetry } from '../infrastructure/config/axiosClient.js';
import { Logger } from '../infrastructure/logger/index.js';
import _ from 'lodash';

const log = Logger.with('IndodaxService');

/**
 * Fetch all Indodax coin prices in IDR.
 * @returns {Promise<object>}
 */
export const FetchIndodaxBatch = async () => {
  try {
    const response = await withRetry(
      () => indodaxClient.get('/ticker_all'),
      {
        maxRetries: 2,
        baseDelayMs: 500,
        onRetry: (error) => {
          log.debug(`Indodax batch fetch tickers retrying | ${error.message}`);
        }
      }
    );

    const tickers = response.data?.tickers;
    if (!tickers) {
      log.warn(`Invalid response format from Indodax batch: missing tickers object`);
      return {};
    }

    const out = {};
    _.forOwn(tickers, (tickerData, pair) => {
      if (tickerData && tickerData.last && pair.endsWith('_idr')) {
        // pair is like "btc_idr", extract "btc"
        const coin = pair.split('_')[0].toLowerCase();
        out[coin] = {
          price: parseFloat(tickerData.last),
          bid:   parseFloat(tickerData.buy ?? tickerData.last),
          ask:   parseFloat(tickerData.sell ?? tickerData.last)
        };
      }
    });
    return out;
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Indodax batch tickers, Cloudflare/Network blockage possible: ${err.message}`);
  }
  return {};
};

/**
 * Fetch Indodax price for a specific coin in IDR.
 * @param {string} coin 
 * @returns {Promise<number|null>}
 */
export const FetchIndodaxPrice = async (coin) => {
  try {
    const prices = await FetchIndodaxBatch();
    return prices[coin.toLowerCase()]?.price ?? null;
  } catch (error) {
    const err = /** @type {any} */ (error);
    log.warn(`Failed to fetch Indodax price for ${coin} | ${err.message}`);
  }
  return null;
};
