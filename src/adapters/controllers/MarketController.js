import { BaseResponse } from '../../shared/utils/baseResponse.js';
import { GetMarketData } from '../../core/usecases/market/GetMarketData.js';
import { CheckIntegrationsHealth } from '../../core/usecases/market/CheckIntegrationsHealth.js';
import { GetLeaderboard } from '../../core/usecases/market/GetLeaderboard.js';
import { GetExchangeRate } from '../../core/usecases/market/GetExchangeRate.js';
import { GetBestTimeAnalytics } from '../../core/usecases/market/GetBestTimeAnalytics.js';
import { GetWithdrawalFees } from '../../core/usecases/market/GetWithdrawalFees.js';
import { CalculateCapitalAllocation } from '../../core/usecases/market/CalculateCapitalAllocation.js';
import { GetWhaleAlerts } from '../../core/usecases/market/GetWhaleAlerts.js';
import { GetFundingRates } from '../../core/usecases/market/GetFundingRates.js';
import { GetLiquidations } from '../../core/usecases/market/GetLiquidations.js';
import { CalculateSlippageEstimation } from '../../core/usecases/market/CalculateSlippageEstimation.js';

export const MarketController = {
  getMarketData: async (c) => {
    const data = await GetMarketData();
    return BaseResponse(c, data, 'Successfully retrieved market data');
  },

  getIntegrationsHealth: async (c) => {
    const data = await CheckIntegrationsHealth();
    return BaseResponse(c, data, 'Successfully retrieved integrations health');
  },

  getLeaderboard: async (c) => {
    const data = await GetLeaderboard();
    return BaseResponse(c, data, 'Successfully retrieved leaderboard statistics');
  },

  getExchangeRate: async (c) => {
    const result = GetExchangeRate();
    return BaseResponse(c, result, 'USD/IDR rate retrieved from backend cache');
  },

  getBestTimeAnalytics: async (c) => {
    const symbol = c.req.query('symbol') || 'BTCUSDT';
    const lookbackDays = Number(c.req.query('lookbackDays')) || 7;
    const data = await GetBestTimeAnalytics({ symbol, lookbackDays });
    return BaseResponse(c, data, 'Successfully retrieved best time to trade analytics');
  },

  getWithdrawalFees: async (c) => {
    const data = GetWithdrawalFees();
    return BaseResponse(c, data, 'Successfully retrieved withdrawal fees data');
  },

  getCapitalAllocation: async (c) => {
    const user = c.get('user');
    const capitalIdr = Number(c.req.query('capital')) || 10000000;
    const result = await CalculateCapitalAllocation({ user, capitalIdr });
    return BaseResponse(c, result, 'Berhasil menghitung rekomendasi alokasi modal.');
  },

  getWhaleAlerts: async (c) => {
    const user = c.get('user');
    const data = await GetWhaleAlerts({ user });
    return BaseResponse(c, data, 'Successfully retrieved whale alerts');
  },

  getFundingRates: async (c) => {
    const user = c.get('user');
    const data = await GetFundingRates({ user });
    return BaseResponse(c, data, 'Successfully retrieved live funding rates and APY metrics');
  },

  getLiquidations: async (c) => {
    const user = c.get('user');
    const minAmountUsd = c.req.query('minAmountUsd');
    const data = await GetLiquidations({ user, minAmountUsd });
    return BaseResponse(c, data, 'Successfully retrieved live liquidations');
  },

  getSlippageEstimation: async (c) => {
    const user = c.get('user');
    const coin = c.req.query('coin');
    const buyExchange = c.req.query('buyExchange');
    const sellExchange = c.req.query('sellExchange');
    const capitalUsd = parseFloat(c.req.query('capitalUsd')) || 10000;
    const result = await CalculateSlippageEstimation({
      user,
      coin,
      buyExchange,
      sellExchange,
      capitalUsd,
    });
    return BaseResponse(c, result, 'Berhasil menghitung estimasi slippage order book.');
  },
};
