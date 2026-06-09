import { GetCachedUSDIDR } from '../../../service/aggregatorService.js';

export const GetExchangeRate = () => {
  const rate = GetCachedUSDIDR();
  return { usdIdrRate: rate };
};
