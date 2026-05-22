import axios from 'axios';
import 'dotenv/config';

/**
 * DRY helper to create configured Axios instances.
 */
const createHttpClient = (baseURL, timeoutMs, extraHeaders = {}) => {
  return axios.create({
    baseURL,
    timeout: timeoutMs,
    headers: {
      accept: 'application/json',
      ...extraHeaders,
    },
  });
};

// ─── HTTP REST Clients ────────────────────────────────────────────────────────

export const binanceClient = createHttpClient(
  process.env.BINANCE_BASE_URL || 'https://api.binance.com/api/v3',
  Number(process.env.BINANCE_TIMEOUT_MS) || 5000
);

export const coincapClient = createHttpClient(
  process.env.COINCAP_BASE_URL || 'https://rest.coincap.io/v3',
  Number(process.env.COINCAP_TIMEOUT_MS) || 10000,
  { Authorization: `Bearer ${process.env.COINCAP_API_KEY || ''}` }
);

export const coingeckoClient = createHttpClient(
  process.env.COINGECKO_BASE_URL || 'https://api.coingecko.com/api/v3',
  Number(process.env.COINGECKO_TIMEOUT_MS) || 12000,
  { 'x-cg-demo-api-key': process.env.COINGECKO_API_KEY || '' }
);

// ─── Generic Retry Mechanism ──────────────────────────────────────────────────

export const withRetry = async (executeCall, options = {}) => {
  const maxRetries = options.maxRetries || 3;
  const baseDelayMilliseconds = options.baseDelayMs || 1000;
  const onRetry = options.onRetry;

  let attempt = 0;

  while (true) {
    try {
      return await executeCall();
    } catch (error) {
      attempt++;

      const isExplicitTimeout = error.code === 'ECONNABORTED';
      const isNetworkTimeout = error.code === 'ETIMEDOUT';
      const isRateLimit = error.response?.status === 429;
      const isServerError = error.response?.status !== undefined && error.response.status >= 500;

      const isRetryable = isExplicitTimeout || isNetworkTimeout || isRateLimit || isServerError;

      if (!isRetryable) {
        throw error;
      }
      if (attempt > maxRetries) {
        throw error;
      }

      if (onRetry) {
        onRetry(error, attempt);
      }

      const delay = baseDelayMilliseconds * attempt;
      await new Promise((resolve) => {
        setTimeout(resolve, delay);
      });
    }
  }
};
