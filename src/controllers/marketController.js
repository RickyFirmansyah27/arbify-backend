import { GetMarketDataFromSources, CheckIntegrationsHealth } from '../service/aggregatorService.js';
import { BaseResponse } from '../helper/baseResponse.js';

export const MarketController = {
  getMarketData: async (c) => {
    try {
      const data = await GetMarketDataFromSources();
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
  }
};
