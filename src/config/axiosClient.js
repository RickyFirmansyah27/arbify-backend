import axios from 'axios';
import 'dotenv/config';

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

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[\r\n]/g, '');
};

let binanceRaw = cleanEnvVar(process.env.BINANCE_BASE_URL || process.env.BINANCE_REST_URL || 'https://api.binance.com/api/v3');
if (binanceRaw.endsWith('/ticker/24hr')) {
  binanceRaw = binanceRaw.substring(0, binanceRaw.length - '/ticker/24hr'.length);
}
const binanceBaseURL = binanceRaw || 'https://api.binance.com/api/v3';

const coincapBaseURL = cleanEnvVar(process.env.COINCAP_BASE_URL || process.env.COINCAP_REST_URL || 'https://rest.coincap.io/v3');
const coingeckoBaseURL = cleanEnvVar(process.env.COINGECKO_BASE_URL || process.env.COINGECKO_REST_URL || 'https://api.coingecko.com/api/v3');
const bybitBaseURL = cleanEnvVar(process.env.BYBIT_BASE_URL || 'https://api.bybit.com/v5');
const gateioBaseURL = cleanEnvVar(process.env.GATEIO_BASE_URL || 'https://api.gateio.ws/api/v4');

const coincapApiKey = cleanEnvVar(process.env.COINCAP_API_KEY);
const coingeckoApiKey = cleanEnvVar(process.env.COINGECKO_API_KEY);

// ─── HTTP REST Clients ────────────────────────────────────────────────────────

export const binanceClient = createHttpClient(
  binanceBaseURL,
  Number(process.env.BINANCE_TIMEOUT_MS) || 5000
);

export const bybitClient = createHttpClient(
  bybitBaseURL,
  Number(process.env.BYBIT_TIMEOUT_MS) || 5000
);

export const gateioClient = createHttpClient(
  gateioBaseURL,
  Number(process.env.GATEIO_TIMEOUT_MS) || 5000
);

export const coincapClient = createHttpClient(
  coincapBaseURL,
  Number(process.env.COINCAP_TIMEOUT_MS) || 10000,
  {
    ...(coincapApiKey ? { Authorization: `Bearer ${coincapApiKey}` } : {}),
    Origin: 'https://pro.coincap.io',
    Referer: 'https://pro.coincap.io/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36 OPR/131.0.0.0'
  }
);

export const coingeckoClient = createHttpClient(
  coingeckoBaseURL,
  Number(process.env.COINGECKO_TIMEOUT_MS) || 12000,
  coingeckoApiKey ? { 'x-cg-demo-api-key': coingeckoApiKey } : {}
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
