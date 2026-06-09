import { GetMarketDataFromSources } from '../../../service/aggregatorService.js';

export const GetMarketData = async () => {
  const data = await GetMarketDataFromSources();
  return data;
};
