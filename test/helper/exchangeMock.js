import {
  binanceClient,
  tokocryptoClient,
  indodaxClient,
  rekuClient,
  pintuClient,
  gateioClient,
  exchangeRateClient
} from '../../src/config/axiosClient.js';
import { coinConfig, COIN_KEYS } from '../../src/config/coinConfig.js';

export const setupExchangeMock = () => {
  // Binance client mock (klines only for now)
  binanceClient.defaults.adapter = async (config) => {
    if (config.url.includes('/klines')) {
      const symbol = config.params?.symbol || 'BTCUSDT';
      const price = symbol.startsWith('BTC') ? 60000 : 3000;
      const mockKline = [
        [
          Date.now() - 10000, // Open time
          String(price),      // Open
          String(price + 10), // High
          String(price - 10), // Low
          String(price),      // Close (latest price)
          "1.0",              // Volume
          Date.now(),         // Close time
          "60000.0",          // Quote asset volume
          10,                 // Number of trades
          "0.5",              // Taker buy base asset volume
          "30000.0",          // Taker buy quote asset volume
          "0"                 // Ignore
        ]
      ];
      // Return 600 of them if limit is 600
      const limit = config.params?.limit || 1;
      const data = Array.from({ length: limit }, (_, i) => {
        const k = [...mockKline[0]];
        k[0] = Date.now() - (limit - i) * 1000;
        k[6] = k[0] + 999;
        return k;
      });
      return { data, status: 200, statusText: 'OK', headers: {}, config };
    }
    return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config };
  };

  // Tokocrypto client mock
  tokocryptoClient.defaults.adapter = async (config) => {
    if (config.url.includes('/ticker/bookTicker')) {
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
      return { data, status: 200, statusText: 'OK', headers: {}, config };
    }
    return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config };
  };

  // Gate.io client mock
  gateioClient.defaults.adapter = async (config) => {
    if (config.url.includes('/spot/tickers')) {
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
      return { data, status: 200, statusText: 'OK', headers: {}, config };
    }
    return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config };
  };

  // Indodax client mock
  indodaxClient.defaults.adapter = async (config) => {
    if (config.url.includes('/ticker_all')) {
      const tickers = {};
      COIN_KEYS.forEach(coin => {
        const usdPrice = coin === 'btc' ? 60000 : 3000;
        const idrPrice = usdPrice * 16200; // using 16200 rate
        tickers[`${coin}_idr`] = {
          last: String(idrPrice),
          buy: String(idrPrice - 1000),
          sell: String(idrPrice + 1000)
        };
      });
      return { data: { tickers }, status: 200, statusText: 'OK', headers: {}, config };
    }
    return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config };
  };

  // Reku client mock
  rekuClient.defaults.adapter = async (config) => {
    if (config.url.includes('/price')) {
      const data = COIN_KEYS.map(coin => {
        const usdPrice = coin === 'btc' ? 60000 : 3000;
        const idrPrice = usdPrice * 16200;
        return {
          cd: coin.toUpperCase(),
          c: String(idrPrice)
        };
      });
      return { data, status: 200, statusText: 'OK', headers: {}, config };
    }
    return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config };
  };

  // Pintu client mock
  pintuClient.defaults.adapter = async (config) => {
    if (config.url.includes('/price-changes')) {
      const payload = COIN_KEYS.map(coin => {
        const usdPrice = coin === 'btc' ? 60000 : 3000;
        const idrPrice = usdPrice * 16200;
        return {
          pair: `${coin.toUpperCase()}/IDR`,
          latestPrice: String(idrPrice)
        };
      });
      return { data: { payload }, status: 200, statusText: 'OK', headers: {}, config };
    }
    return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config };
  };

  // ExchangeRate client mock
  exchangeRateClient.defaults.adapter = async (config) => {
    if (config.url.includes('/latest/USD')) {
      const data = {
        rates: {
          IDR: 16200
        }
      };
      return { data, status: 200, statusText: 'OK', headers: {}, config };
    }
    return { data: {}, status: 404, statusText: 'Not Found', headers: {}, config };
  };
};
