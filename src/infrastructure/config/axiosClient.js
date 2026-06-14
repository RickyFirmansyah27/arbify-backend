import axios from 'axios';
import { HttpsProxyAgent } from 'https-proxy-agent';
import 'dotenv/config';

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') {
    return '';
  }
  return val.trim().replace(/[\r\n]/g, '');
};

const proxyUrl = cleanEnvVar(process.env.PROXY_URL);
const httpsAgent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;

const createHttpClient = (baseURL, timeoutMs, extraHeaders = {}, useProxy = false) => {
  const options = {
    baseURL,
    timeout: timeoutMs,
    headers: {
      'User-Agent': BROWSER_UA,
      accept: 'application/json',
      ...extraHeaders,
    },
  };
  if (useProxy && httpsAgent) {
    options.httpsAgent = httpsAgent;
    options.proxy = false; // Disable axios default proxy handling to force custom agent
  }
  return axios.create(options);
};

let binanceRaw = cleanEnvVar(process.env.BINANCE_BASE_URL || process.env.BINANCE_REST_URL || 'https://api.binance.com/api/v3');
if (binanceRaw.endsWith('/ticker/24hr')) {
  binanceRaw = binanceRaw.substring(0, binanceRaw.length - '/ticker/24hr'.length);
}
const binanceBaseURL = binanceRaw || 'https://api.binance.com/api/v3';

const bybitBaseURL = cleanEnvVar(process.env.BYBIT_BASE_URL || 'https://api.bybit.com/v5');
const gateioBaseURL = cleanEnvVar(process.env.GATEIO_BASE_URL || 'https://api.gateio.ws/api/v4');
const tokocryptoBaseURL = cleanEnvVar(process.env.TOKOCRYPTO_BASE_URL || 'https://www.tokocrypto.site');
const indodaxBaseURL = cleanEnvVar(process.env.INDODAX_BASE_URL || 'https://indodax.com/api');
const exchangeRateBaseURL = cleanEnvVar(process.env.EXCHANGERATE_BASE_URL || 'https://open.er-api.com/v6');
const rekuBaseURL = cleanEnvVar(process.env.REKU_BASE_URL || 'https://api.reku.id/v2');
const pintuBaseURL = cleanEnvVar(process.env.PINTU_BASE_URL || 'https://api.pintu.co.id/v2');

export const binanceClient = createHttpClient(
  binanceBaseURL,
  Number(process.env.BINANCE_TIMEOUT_MS) || 5000,
  {},
  true
);

export const bybitClient = createHttpClient(
  bybitBaseURL,
  Number(process.env.BYBIT_TIMEOUT_MS) || 5000
);

export const gateioClient = createHttpClient(
  gateioBaseURL,
  Number(process.env.GATEIO_TIMEOUT_MS) || 5000
);

const IDR_BROWSER_HEADERS = {
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  'Referer': 'https://www.google.com/',
  'Cache-Control': 'no-cache',
  'Pragma': 'no-cache',
};

export const tokocryptoClient = createHttpClient(
  tokocryptoBaseURL,
  Number(process.env.TOKOCRYPTO_TIMEOUT_MS) || 8000,
  IDR_BROWSER_HEADERS
);

export const indodaxClient = createHttpClient(
  indodaxBaseURL,
  Number(process.env.INDODAX_TIMEOUT_MS) || 12000,
  IDR_BROWSER_HEADERS
);

export const exchangeRateClient = createHttpClient(
  exchangeRateBaseURL,
  Number(process.env.EXCHANGERATE_TIMEOUT_MS) || 8000
);

export const rekuClient = createHttpClient(
  rekuBaseURL,
  Number(process.env.REKU_TIMEOUT_MS) || 8000,
  IDR_BROWSER_HEADERS
);

export const pintuClient = createHttpClient(
  pintuBaseURL,
  Number(process.env.PINTU_TIMEOUT_MS) || 12000,
  IDR_BROWSER_HEADERS
);

export const withRetry = async (executeCall, options = {}) => {
  const maxRetries = options.maxRetries || 3;
  const baseDelayMilliseconds = options.baseDelayMs || 1000;
  const onRetry = options.onRetry;

  let attempt = 0;

  while (true) {
    try {
      return await executeCall();
    } catch (error) {
      const err = error;
      attempt++;

      const isExplicitTimeout = err.code === 'ECONNABORTED';
      const isNetworkTimeout = err.code === 'ETIMEDOUT';
      const isRateLimit = err.response?.status === 429;
      const isServerError = err.response?.status !== undefined && err.response.status >= 500;

      const isRetryable = isExplicitTimeout || isNetworkTimeout || isRateLimit || isServerError;

      if (!isRetryable) {
        throw err;
      }
      if (attempt > maxRetries) {
        throw err;
      }

      if (onRetry) {
        onRetry(err, attempt);
      }

      const delay = baseDelayMilliseconds * attempt + Math.floor(Math.random() * 500);
      await new Promise((resolve) => {
        setTimeout(resolve, delay);
      });
    }
  }
};
