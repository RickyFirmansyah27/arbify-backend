import { GetMarketDataFromSources } from '../../../infrastructure/services/aggregatorService.js';

export const GetMarketData = async () => {
  const data = await GetMarketDataFromSources();
  return data;
};
