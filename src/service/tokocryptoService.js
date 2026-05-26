import { Logger } from '../helper/logger.js';

const log = Logger.with('TokocryptoService');

export const FetchTokocryptoPrice = async (coin) => {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    const symbol = `${coin.toUpperCase()}_USDT`;
    const response = await fetch(`https://api.tokocrypto.com/open/v1/market/price?symbol=${symbol}`, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (response.ok) {
      const data = await response.json();
      const price = data?.data?.price;
      if (price) {
        return parseFloat(price);
      }
    }
  } catch (error) {
    log.warn(`Failed to fetch Tokocrypto price for ${coin} | ${error.message}`);
  }
  return null;
};
