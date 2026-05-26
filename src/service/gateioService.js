import { gateioClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('GateioService');

const coinConfig = {
  btc: 'BTC_USDT',
  eth: 'ETH_USDT',
  sol: 'SOL_USDT',
};
const COIN_KEYS = Object.keys(coinConfig);

export const FetchGateioBatch = async () => {
  try {
    const response = await withRetry(
      () => {
        return gateioClient.get('/spot/tickers');
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Gate.io batch tickers retrying | ${error.message}`);
        }
      }
    );

    const list = response.data;
    if (!Array.isArray(list)) {
      return {};
    }

    const out = {};
    COIN_KEYS.forEach((coin) => {
      const gateioSymbol = coinConfig[coin];
      const ticker = list.find((item) => item.currency_pair === gateioSymbol);
      if (ticker?.last) {
        out[coin] = {
          price: parseFloat(ticker.last),
          change24h: parseFloat(ticker.change_percentage ?? 0),
          volume24h: parseFloat(ticker.base_volume ?? 0),
          marketCap: 0,
        };
      }
    });
    return out;
  } catch (error) {
    log.warn(`Failed to fetch Gate.io ticker batch | ${error.message}`);
  }
  return {};
};
