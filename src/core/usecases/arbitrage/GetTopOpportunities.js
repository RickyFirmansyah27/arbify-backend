import _ from 'lodash';
import { RunSpreadScan, GetCachedScan, GetOpportunitiesForCoin } from '../../../service/scannerService.js';
import { ForbiddenError } from '../../../shared/utils/customErrors.js';

const FREE_COINS = new Set(['btc', 'eth', 'bnb']);

export const GetTopOpportunities = async ({ user, coin, limit = 20, localOnly = false }) => {
  const userRole = user?.role || 'FREE';

  if (userRole === 'FREE') {
    if (coin) {
      if (!FREE_COINS.has(coin.toLowerCase())) {
        throw new ForbiddenError('Akses terbatas untuk pengguna FREE. Koin ini terkunci.');
      }
    }
  }

  let scan = GetCachedScan();
  if (!scan) {
    scan = await RunSpreadScan();
  }

  let opportunities = scan.topOpportunities;

  if (coin) {
    opportunities = GetOpportunitiesForCoin(coin.toLowerCase());
  }

  if (userRole === 'FREE') {
    opportunities = _.filter(opportunities, (op) => {
      return FREE_COINS.has(op.coin.toLowerCase());
    });
  }

  if (localOnly) {
    opportunities = _.filter(opportunities, 'isLocalRoute');
  }

  let maxLimit = limit;
  if (userRole === 'FREE') {
    maxLimit = Math.min(limit, 3);
  }
  if (userRole === 'STARTER') {
    maxLimit = Math.min(limit, 10);
  }
  if (userRole === 'PRO') {
    maxLimit = Math.min(limit, 20);
  }

  const isProOrAbove = userRole === 'PRO' || userRole === 'ELITE';
  let slicedOps = opportunities.slice(0, maxLimit);
  if (!isProOrAbove) {
    slicedOps = _.map(slicedOps, (op) => {
      const newOp = { ...op };
      delete newOp.scoreBreakdown;
      return newOp;
    });
  }

  return {
    count: Math.min(opportunities.length, maxLimit),
    scanTimestamp: scan.scanTimestamp,
    opportunities: slicedOps,
  };
};
