import { GetMarketDataFromSources, CheckIntegrationsHealth, GetCachedUSDIDR } from '../service/aggregatorService.js';
import { QueryLeaderboardRoutes, QueryLeaderboardCoins } from '../service/dbService.js';
import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('MarketController');

// ─── Leaderboard In-Memory Cache (BTN-05 fix) ──────────────────────────────────
// Refresh every 30s to avoid hammering Turso on each frontend poll (N users × 5s)
let leaderboardCache = null;
let leaderboardLastFetch = 0;
const LEADERBOARD_TTL_MS = 30_000;

const refreshLeaderboardCache = async () => {
  const [routes, coins] = await Promise.all([
    QueryLeaderboardRoutes(24),
    QueryLeaderboardCoins(24)
  ]);
  leaderboardCache = {
    routes: routes.map(item => ({
      buyExchange: item.best_buy_provider,
      sellExchange: item.best_sell_provider,
      frequency: item.frequency,
      avgSpread: parseFloat(Number(item.avg_spread || 0).toFixed(4))
    })),
    hotCoins: coins.map(item => ({
      coin: String(item.symbol).replace('usdt', '').toLowerCase(),
      frequency: item.frequency
    }))
  };
  leaderboardLastFetch = Date.now();
};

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
      const now = Date.now();
      if (!leaderboardCache || now - leaderboardLastFetch > LEADERBOARD_TTL_MS) {
        await refreshLeaderboardCache();
      }
      return BaseResponse(c, 'Successfully retrieved leaderboard statistics', 'success', leaderboardCache);
    } catch (err) {
      log.error(`Leaderboard fetch failed: ${err.message}`);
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

