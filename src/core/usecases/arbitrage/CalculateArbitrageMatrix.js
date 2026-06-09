import _ from 'lodash';
import { RunSpreadScan, GetCachedScan } from '../../../service/scannerService.js';
import { ForbiddenError, RateLimitError } from '../../../shared/utils/customErrors.js';

const freeMatrixRequests = new Map();
const FREE_COINS = new Set(['btc', 'eth', 'bnb']);

export const CalculateArbitrageMatrix = async ({ user, clientIp, coin, minSpread = 0, limit = 100 }) => {
  const userRole = user?.role || 'FREE';

  if (userRole === 'FREE') {
    const now = Date.now();
    const lastRequest = freeMatrixRequests.get(clientIp) || 0;
    if (now - lastRequest < 60000) {
      throw new RateLimitError('Jeda request 60 detik aktif untuk tier FREE. Silakan upgrade ke STARTER untuk akses real-time.');
    }
    freeMatrixRequests.set(clientIp, now);
  }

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

  let matrix = scan.matrix;

  if (userRole === 'FREE') {
    matrix = _.filter(matrix, (op) => {
      return FREE_COINS.has(op.coin.toLowerCase());
    });
  }
  if (userRole !== 'FREE') {
    if (coin) {
      matrix = _.filter(matrix, (op) => {
        return op.coin === coin.toLowerCase();
      });
    }
  }

  if (minSpread > 0) {
    matrix = _.filter(matrix, (op) => {
      return op.netProfitPct >= minSpread;
    });
  }

  const isProOrAbove = userRole === 'PRO' || userRole === 'ELITE';
  let slicedMatrix = matrix.slice(0, limit);
  if (!isProOrAbove) {
    slicedMatrix = _.map(slicedMatrix, (op) => {
      const newOp = { ...op };
      delete newOp.scoreBreakdown;
      return newOp;
    });
  }

  return {
    total: matrix.length,
    scanTimestamp: scan.scanTimestamp,
    matrix: slicedMatrix,
  };
};
