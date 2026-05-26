import { Logger } from '../helper/logger.js';

const log = Logger.with('IndodaxService');

export const FetchIndodaxPrice = async (coin) => {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    const response = await fetch(`https://api.indodax.com/api/ticker/${coin}_idr`, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (response.ok) {
      const data = await response.json();
      const last = data?.ticker?.last;
      if (last) {
        return parseFloat(last);
      }
    }
  } catch (error) {
    log.warn(`Failed to fetch Indodax price for ${coin} | ${error.message}`);
  }
  return null;
};
