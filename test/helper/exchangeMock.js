import {
  binanceClient,
  bybitClient,
  tokocryptoClient,
  indodaxClient,
  rekuClient,
  pintuClient,
  gateioClient,
  exchangeRateClient
} from '../../src/infrastructure/config/axiosClient.js';
import { coinConfig, COIN_KEYS } from '../../src/infrastructure/config/coinConfig.js';

export const setupExchangeMock = () => {
  // Binance client mock
  binanceClient.interceptors.request.use((config) => {
    config.adapter = async (cfg) => {
      if (cfg.url.includes('/klines')) {
        const symbol = cfg.params?.symbol || 'BTCUSDT';
        const price = symbol.startsWith('BTC') ? 60000 : 3000;
        const limit = cfg.params?.limit || 1;
        const data = Array.from({ length: limit }, (_, i) => {
          return [
            Date.now() - (limit - i) * 1000, // Open time
            String(price),      // Open
            String(price + 10), // High
            String(price - 10), // Low
            String(price),      // Close (latest price)
            "1.0",              // Volume
            Date.now() - (limit - i) * 1000 + 999, // Close time
            "60000.0",          // Quote asset volume
            10,                 // Number of trades
            "0.5",              // Taker buy base asset volume
            "30000.0",          // Taker buy quote asset volume
            "0"                 // Ignore
          ];
        });
        return { data, status: 200, statusText: 'OK', headers: {}, config: cfg };
      }
      if (cfg.url.includes('/ticker/bookTicker')) {
        const data = COIN_KEYS.map(coin => {
          const binanceSymbol = coinConfig[coin].binance;
          const price = coin === 'btc' ? 60000 : 3000;
          return {
            symbol: binanceSymbol,
            bidPrice: String(price - 2),
            askPrice: String(price + 2),
            bidQty: "1.0",
            askQty: "1.0"
          };
        });
        return { data, status: 200, statusText: 'OK', headers: {}, config: cfg };
      }
      if (cfg.url.includes('/ticker/24hr')) {
        const data = COIN_KEYS.map(coin => {
          const binanceSymbol = coinConfig[coin].binance;
          const price = coin === 'btc' ? 60000 : 3000;
          return {
            symbol: binanceSymbol,
            priceChangePercent: "1.5",
            quoteVolume: "200000"
          };
        });
        return { data, status: 200, statusText: 'OK', headers: {}, config: cfg };
      }
      return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config: cfg };
    };
    return config;
  });

  // Tokocrypto client mock
  tokocryptoClient.interceptors.request.use((config) => {
    config.adapter = async (cfg) => {
      if (cfg.url.includes('/ticker/bookTicker')) {
        const data = COIN_KEYS.map(coin => {
          const binanceSymbol = coinConfig[coin].binance;
          const price = coin === 'btc' ? 60000 : 3000;
          return {
            symbol: binanceSymbol,
            bidPrice: String(price - 2),
            askPrice: String(price + 2),
            bidQty: "1.0",
            askQty: "1.0"
          };
        });
        return { data, status: 200, statusText: 'OK', headers: {}, config: cfg };
      }
      return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config: cfg };
    };
    return config;
  });

  // Gate.io client mock
  gateioClient.interceptors.request.use((config) => {
    config.adapter = async (cfg) => {
      if (cfg.url.includes('/spot/tickers')) {
        const data = COIN_KEYS.map(coin => {
          const gateioSymbol = coinConfig[coin].gateio;
          const price = coin === 'btc' ? 60000 : 3000;
          return {
            currency_pair: gateioSymbol,
            last: String(price),
            highest_bid: String(price - 5),
            lowest_ask: String(price + 5),
            change_percentage: "0.2",
            base_volume: "50"
          };
        });
        return { data, status: 200, statusText: 'OK', headers: {}, config: cfg };
      }
      return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config: cfg };
    };
    return config;
  });

  // Indodax client mock
  indodaxClient.interceptors.request.use((config) => {
    config.adapter = async (cfg) => {
      if (cfg.url.includes('/ticker_all')) {
        const tickers = {};
        COIN_KEYS.forEach(coin => {
          const usdPrice = coin === 'btc' ? 60000 : 3000;
          const idrPrice = usdPrice * 16200;
          tickers[`${coin}_idr`] = {
            last: String(idrPrice),
            buy: String(idrPrice - 1000),
            sell: String(idrPrice + 1000)
          };
        });
        return { data: { tickers }, status: 200, statusText: 'OK', headers: {}, config: cfg };
      }
      return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config: cfg };
    };
    return config;
  });

  // Reku client mock
  rekuClient.interceptors.request.use((config) => {
    config.adapter = async (cfg) => {
      if (cfg.url.includes('/price')) {
        const data = COIN_KEYS.map(coin => {
          const usdPrice = coin === 'btc' ? 60000 : 3000;
          const idrPrice = usdPrice * 16200;
          return {
            cd: coin.toUpperCase(),
            c: String(idrPrice)
          };
        });
        return { data, status: 200, statusText: 'OK', headers: {}, config: cfg };
      }
      return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config: cfg };
    };
    return config;
  });

  // Pintu client mock
  pintuClient.interceptors.request.use((config) => {
    config.adapter = async (cfg) => {
      if (cfg.url.includes('/price-changes')) {
        const payload = COIN_KEYS.map(coin => {
          const usdPrice = coin === 'btc' ? 60000 : 3000;
          const idrPrice = usdPrice * 16200;
          return {
            pair: `${coin.toUpperCase()}/IDR`,
            latestPrice: String(idrPrice)
          };
        });
        return { data: { payload }, status: 200, statusText: 'OK', headers: {}, config: cfg };
      }
      return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config: cfg };
    };
    return config;
  });

  // ExchangeRate client mock
  exchangeRateClient.interceptors.request.use((config) => {
    config.adapter = async (cfg) => {
      if (cfg.url.includes('/latest/USD')) {
        const data = {
          rates: {
            IDR: 16200
          }
        };
        return { data, status: 200, statusText: 'OK', headers: {}, config: cfg };
      }
      return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config: cfg };
    };
    return config;
  });

  // Bybit client mock
  bybitClient.interceptors.request.use((config) => {
    config.adapter = async (cfg) => {
      if (cfg.url.includes('/market/tickers')) {
        const list = COIN_KEYS.map(coin => {
          const bybitSymbol = coinConfig[coin].bybit;
          const price = coin === 'btc' ? 60000 : 3000;
          return {
            symbol: bybitSymbol,
            lastPrice: String(price),
            prevPrice24h: String(price - 10),
            bid1Price: String(price - 2),
            ask1Price: String(price + 2),
            volume24h: "100"
          };
        });
        return { data: { result: { list } }, status: 200, statusText: 'OK', headers: {}, config: cfg };
      }
      return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config: cfg };
    };
    return config;
  });
};
