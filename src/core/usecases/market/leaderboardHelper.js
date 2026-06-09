import { QueryLeaderboardRoutes, QueryLeaderboardCoins } from '../../../infrastructure/database/dbService.js';

let leaderboardCache = null;
let leaderboardLastFetch = 0;
const LEADERBOARD_TTL_MS = 21600000;

export const GetLeaderboardData = async () => {
  const now = Date.now();
  if (!leaderboardCache) {
    const [routes, coins] = await Promise.all([
      QueryLeaderboardRoutes(24),
      QueryLeaderboardCoins(24)
    ]);
    leaderboardCache = {
      routes: routes.map(item => {
        return {
          buyExchange: item.best_buy_provider,
          sellExchange: item.best_sell_provider,
          frequency: item.frequency,
          avgSpread: parseFloat(Number(item.avg_spread || 0).toFixed(4))
        };
      }),
      hotCoins: coins.map(item => {
        return {
          coin: String(item.symbol).replace('usdt', '').toLowerCase(),
          frequency: item.frequency
        };
      })
    };
    leaderboardLastFetch = now;
  }
  if (now - leaderboardLastFetch > LEADERBOARD_TTL_MS) {
    const [routes, coins] = await Promise.all([
      QueryLeaderboardRoutes(24),
      QueryLeaderboardCoins(24)
    ]);
    leaderboardCache = {
      routes: routes.map(item => {
        return {
          buyExchange: item.best_buy_provider,
          sellExchange: item.best_sell_provider,
          frequency: item.frequency,
          avgSpread: parseFloat(Number(item.avg_spread || 0).toFixed(4))
        };
      }),
      hotCoins: coins.map(item => {
        return {
          coin: String(item.symbol).replace('usdt', '').toLowerCase(),
          frequency: item.frequency
        };
      })
    };
    leaderboardLastFetch = now;
  }
  return leaderboardCache;
};
