export const WITHDRAWAL_FEES = {
  USDT: {
    ERC20: { binance: 10.0, bybit: 10.0, gateio: 12.0, tokocrypto: 10.0, indodax: 10.0, reku: 10.0, pintu: 10.0 },
    TRC20: { binance: 1.0, bybit: 1.5, gateio: 1.5, tokocrypto: 1.0, indodax: 1.0, reku: 1.0, pintu: 1.0 },
    BEP20: { binance: 0.3, bybit: 0.3, gateio: 0.5, tokocrypto: 0.3, indodax: 0.5, reku: 0.5, pintu: 0.3 },
    SOL: { binance: 1.0, bybit: 1.0, gateio: 1.0, tokocrypto: 1.0, indodax: 1.0, reku: 1.0, pintu: 1.0 },
  },
  BTC: {
    BTC: { binance: 0.0005, bybit: 0.0005, gateio: 0.0008, tokocrypto: 0.0004, indodax: 0.0005, reku: 0.0005, pintu: 0.0005 },
    BEP20: { binance: 0.000006, bybit: 0.000006, gateio: 0.00001, tokocrypto: 0.000006, indodax: 0.00001, reku: 0.00001, pintu: 0.000006 }
  },
  ETH: {
    ERC20: { binance: 0.003, bybit: 0.003, gateio: 0.004, tokocrypto: 0.003, indodax: 0.003, reku: 0.003, pintu: 0.003 },
    BEP20: { binance: 0.0001, bybit: 0.0001, gateio: 0.0002, tokocrypto: 0.0001, indodax: 0.0002, reku: 0.0002, pintu: 0.0001 }
  },
  XRP: {
    RIPPLE: { binance: 0.25, bybit: 0.25, gateio: 0.5, tokocrypto: 0.25, indodax: 0.25, reku: 0.25, pintu: 0.25 }
  },
  DOGE: {
    DOGE: { binance: 4.0, bybit: 5.0, gateio: 10.0, tokocrypto: 4.0, indodax: 5.0, reku: 5.0, pintu: 5.0 }
  },
  SOL: {
    SOL: { binance: 0.01, bybit: 0.01, gateio: 0.02, tokocrypto: 0.01, indodax: 0.01, reku: 0.01, pintu: 0.01 }
  }
};
