import { GetMarketDataFromSources, CheckIntegrationsHealth, GetCachedUSDIDR } from '../service/aggregatorService.js';
import { QueryLeaderboardRoutes, QueryLeaderboardCoins } from '../service/dbService.js';
import { BaseResponse } from '../helper/baseResponse.js';

export const MarketController = {
  getMarketData: async (c) => {
    try {
      const data = await GetMarketDataFromSources();
      return BaseResponse(c, 'Successfully retrieved market data', 'success', data);
    } catch {
      return BaseResponse(c, 'Failed to fetch market data', 'internalServerError');
    }
  },
  getIntegrationsHealth: async (c) => {
    try {
      const data = await CheckIntegrationsHealth();
      return BaseResponse(c, 'Successfully retrieved integrations health', 'success', data);
    } catch {
      return BaseResponse(c, 'Failed to fetch integrations health', 'internalServerError');
    }
  },
  getLeaderboard: async (c) => {
    try {
      const [routes, coins] = await Promise.all([
        QueryLeaderboardRoutes(24),
        QueryLeaderboardCoins(24)
      ]);

      // Map coins from symbol 'btcusdt' -> 'btc'
      const mappedCoins = coins.map(item => ({
        coin: String(item.symbol).replace('usdt', '').toLowerCase(),
        frequency: item.frequency
      }));

      // Map routes and round average spreads
      const mappedRoutes = routes.map(item => ({
        buyExchange: item.best_buy_provider,
        sellExchange: item.best_sell_provider,
        frequency: item.frequency,
        avgSpread: parseFloat(Number(item.avg_spread || 0).toFixed(4))
      }));

      return BaseResponse(c, 'Successfully retrieved leaderboard statistics', 'success', {
        routes: mappedRoutes,
        hotCoins: mappedCoins
      });
    } catch (err) {
      return BaseResponse(c, `Failed to fetch leaderboard: ${err.message}`, 'internalServerError');
    }
  },

  /**
   * BUG-11 fix: expose backend cached USD/IDR rate so frontend doesn't
   * need to independently call er-api.com (eliminating rate discrepancy).
   */
  getExchangeRate: (c) => {
    const rate = GetCachedUSDIDR();
    return BaseResponse(c, 'USD/IDR rate retrieved from backend cache', 'success', { usdIdrRate: rate });
  }
};

