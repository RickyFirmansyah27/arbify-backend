import { GetCachedUSDIDR } from '../../../infrastructure/services/aggregatorService.js';

export const GetExchangeRate = () => {
  const rate = GetCachedUSDIDR();
  return { usdIdrRate: rate };
};
