import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../infrastructure/logger/index.js';
import { GetMarketData } from '../core/usecases/market/GetMarketData.js';
import { CheckIntegrationsHealth } from '../core/usecases/market/CheckIntegrationsHealth.js';
import { GetLeaderboard } from '../core/usecases/market/GetLeaderboard.js';
import { GetExchangeRate } from '../core/usecases/market/GetExchangeRate.js';
import { GetBestTimeAnalytics } from '../core/usecases/market/GetBestTimeAnalytics.js';
import { GetWithdrawalFees } from '../core/usecases/market/GetWithdrawalFees.js';
import { CalculateCapitalAllocation } from '../core/usecases/market/CalculateCapitalAllocation.js';
import { GetWhaleAlerts } from '../core/usecases/market/GetWhaleAlerts.js';
import { GetFundingRates } from '../core/usecases/market/GetFundingRates.js';
import { GetLiquidations } from '../core/usecases/market/GetLiquidations.js';
import { CalculateSlippageEstimation } from '../core/usecases/market/CalculateSlippageEstimation.js';

const log = Logger.with('MarketController');

const handleUseCaseError = (c, err) => {
  if (err.statusCode === 400) {
    return BaseResponse(c, err.message, 'badRequest');
  }
  if (err.statusCode === 401) {
    return BaseResponse(c, err.message, 'unauthorized');
  }
  if (err.statusCode === 403) {
    return BaseResponse(c, err.message, 'forbidden');
  }
  if (err.statusCode === 404) {
    return BaseResponse(c, err.message, 'notFound');
  }
  return BaseResponse(c, err.message, 'internalServerError');
};

export const MarketController = {
  getMarketData: async (c) => {
    try {
      const data = await GetMarketData();
      return BaseResponse(c, 'Successfully retrieved market data', 'success', data);
    } catch (err) {
      return BaseResponse(c, 'Failed to fetch market data', 'internalServerError');
    }
  },

  getIntegrationsHealth: async (c) => {
    try {
      const data = await CheckIntegrationsHealth();
      return BaseResponse(c, 'Successfully retrieved integrations health', 'success', data);
    } catch (err) {
      return BaseResponse(c, 'Failed to fetch integrations health', 'internalServerError');
    }
  },

  getLeaderboard: async (c) => {
    try {
      const data = await GetLeaderboard();
      return BaseResponse(c, 'Successfully retrieved leaderboard statistics', 'success', data);
    } catch (err) {
      log.error(`Leaderboard fetch failed: ${err.message}`);
      return BaseResponse(c, `Failed to fetch leaderboard: ${err.message}`, 'internalServerError');
    }
  },

  getExchangeRate: (c) => {
    try {
      const result = GetExchangeRate();
      return BaseResponse(c, 'USD/IDR rate retrieved from backend cache', 'success', result);
    } catch (err) {
      return BaseResponse(c, 'Failed to fetch exchange rate', 'internalServerError');
    }
  },

  getBestTimeAnalytics: async (c) => {
    try {
      const symbol = c.req.query('symbol') || 'BTCUSDT';
      const lookbackDays = Number(c.req.query('lookbackDays')) || 7;
      const data = await GetBestTimeAnalytics({ symbol, lookbackDays });
      return BaseResponse(c, 'Successfully retrieved best time to trade analytics', 'success', data);
    } catch (err) {
      log.error(`Best time analytics fetch failed: ${err.message}`);
      return BaseResponse(c, `Failed to fetch best time analytics: ${err.message}`, 'internalServerError');
    }
  },

  getWithdrawalFees: (c) => {
    try {
      const data = GetWithdrawalFees();
      return BaseResponse(c, 'Successfully retrieved withdrawal fees data', 'success', data);
    } catch (err) {
      return BaseResponse(c, 'Failed to fetch withdrawal fees', 'internalServerError');
    }
  },

  getCapitalAllocation: async (c) => {
    try {
      const user = c.get('user');
      const capitalIdr = Number(c.req.query('capital')) || 10000000;
      const result = await CalculateCapitalAllocation({ user, capitalIdr });
      return BaseResponse(c, 'Berhasil menghitung rekomendasi alokasi modal.', 'success', result);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Capital allocation calculation failed: ${err.message}`);
      return BaseResponse(c, `Gagal menghitung alokasi modal: ${err.message}`, 'internalServerError');
    }
  },

  getWhaleAlerts: async (c) => {
    try {
      const user = c.get('user');
      const data = await GetWhaleAlerts({ user });
      return BaseResponse(c, 'Successfully retrieved whale alerts', 'success', data);
    } catch (err) {
      log.error(`Whale alerts fetch failed: ${err.message}`);
      return BaseResponse(c, `Failed to fetch whale alerts: ${err.message}`, 'internalServerError');
    }
  },

  getFundingRates: async (c) => {
    try {
      const user = c.get('user');
      const data = await GetFundingRates({ user });
      return BaseResponse(c, 'Successfully retrieved live funding rates and APY metrics', 'success', data);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Funding rates fetch failed: ${err.message}`);
      return BaseResponse(c, `Failed to fetch funding rates: ${err.message}`, 'internalServerError');
    }
  },

  getLiquidations: async (c) => {
    try {
      const user = c.get('user');
      const data = await GetLiquidations({ user });
      return BaseResponse(c, 'Successfully retrieved live liquidations', 'success', data);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Liquidations fetch failed: ${err.message}`);
      return BaseResponse(c, `Failed to fetch liquidations: ${err.message}`, 'internalServerError');
    }
  },

  getSlippageEstimation: async (c) => {
    try {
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

      return BaseResponse(c, 'Berhasil menghitung estimasi slippage order book.', 'success', result);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Slippage calculation failed: ${err.message}`);
      return BaseResponse(c, `Gagal menghitung slippage: ${err.message}`, 'internalServerError');
    }
  },
};
