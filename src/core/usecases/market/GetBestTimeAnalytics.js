import { GetBestTimeAnalytics as GetBestTimeAnalyticsFromDb } from '../../../infrastructure/database/dbService.js';

export const GetBestTimeAnalytics = async ({ symbol = 'BTCUSDT', lookbackDays = 7 }) => {
  const data = await GetBestTimeAnalyticsFromDb(symbol, lookbackDays);
  return data;
};
