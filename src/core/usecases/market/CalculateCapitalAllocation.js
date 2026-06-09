import orderBy from 'lodash/orderBy.js';
import { ForbiddenError } from '../../../shared/utils/customErrors.js';
import { GetLeaderboardData } from './leaderboardHelper.js';

export const CalculateCapitalAllocation = async ({ user, capitalIdr = 10000000 }) => {
  const userRole = user?.role || null;
  if (!user) {
    throw new ForbiddenError('Gagal menghitung alokasi modal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }
  if (userRole === 'FREE') {
    throw new ForbiddenError('Gagal menghitung alokasi modal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }
  if (userRole === 'STARTER') {
    throw new ForbiddenError('Gagal menghitung alokasi modal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }

  const leaderboardCache = await GetLeaderboardData();
  const routes = leaderboardCache.routes;

  if (!routes) {
    const fallbackAllocation = [
      { exchange: 'Indodax', percentage: 40, amount: capitalIdr * 0.4 },
      { exchange: 'Reku', percentage: 30, amount: capitalIdr * 0.3 },
      { exchange: 'Binance', percentage: 20, amount: capitalIdr * 0.2 },
      { exchange: 'Pintu', percentage: 10, amount: capitalIdr * 0.1 }
    ];
    return fallbackAllocation;
  }
  if (routes.length === 0) {
    const fallbackAllocation = [
      { exchange: 'Indodax', percentage: 40, amount: capitalIdr * 0.4 },
      { exchange: 'Reku', percentage: 30, amount: capitalIdr * 0.3 },
      { exchange: 'Binance', percentage: 20, amount: capitalIdr * 0.2 },
      { exchange: 'Pintu', percentage: 10, amount: capitalIdr * 0.1 }
    ];
    return fallbackAllocation;
  }

  const exchangeCounts = {};
  let totalScore = 0;

  routes.forEach(route => {
    const buyEx = route.buyExchange.toLowerCase();
    const sellEx = route.sellExchange.toLowerCase();
    const weight = route.frequency;

    exchangeCounts[buyEx] = (exchangeCounts[buyEx] || 0) + weight;
    exchangeCounts[sellEx] = (exchangeCounts[sellEx] || 0) + weight;
    totalScore += weight * 2;
  });

  const allocation = orderBy(
    Object.entries(exchangeCounts).map((entry) => {
      const exchange = entry[0];
      const score = entry[1];
      const percentage = parseFloat(((score / totalScore) * 100).toFixed(2));
      const amount = parseFloat(((score / totalScore) * capitalIdr).toFixed(2));
      return {
        exchange: exchange.charAt(0).toUpperCase() + exchange.slice(1),
        percentage,
        amount
      };
    }),
    ['percentage'],
    ['desc']
  );

  return allocation;
};
