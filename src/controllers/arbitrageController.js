import { RunSpreadScan, GetCachedScan, GetOpportunitiesForCoin } from '../service/scannerService.js';
import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../helper/logger.js';
import _ from 'lodash';

const log = Logger.with('ArbitrageController');

// IP store for free matrix request rate-limiting
const freeMatrixRequests = new Map();
const FREE_COINS = new Set(['btc', 'eth', 'bnb']);

export const ArbitrageController = {

  /**
   * GET /api/arbitrage/matrix
   * Returns the full NxN arbitrage opportunity matrix for all coins.
   * Optional query params:
   *   - coin     : filter by specific coin (e.g. 'btc')
   *   - minSpread: minimum net spread % to include (default: 0)
   *   - limit    : max entries to return (default: 100)
   */
  getMatrix: async (c) => {
    try {
      const user = c.get('user') || { id: null, role: 'FREE' };
      const coin = c.req.query('coin');
      const minSpread = parseFloat(c.req.query('minSpread') || '0');
      const limit = parseInt(c.req.query('limit') || '100', 10);

      // Freemium: 60s delay/rate-limit check for FREE tier
      if (user.role === 'FREE') {
        const clientIp = c.req.header('x-forwarded-for') ||
                         c.req.header('x-real-ip') ||
                         '127.0.0.1';
        const now = Date.now();
        const lastRequest = freeMatrixRequests.get(clientIp) || 0;
        
        if (now - lastRequest < 60000) {
          return c.json({
            success: false,
            statusCode: 429,
            message: 'Jeda request 60 detik aktif untuk tier FREE. Silakan upgrade ke STARTER untuk akses real-time.'
          }, 429);
        }
        freeMatrixRequests.set(clientIp, now);
      }

      // Freemium: Gating coins selection for FREE tier
      if (user.role === 'FREE' && coin && !FREE_COINS.has(coin.toLowerCase())) {
        return BaseResponse(c, 'Akses terbatas untuk pengguna FREE. Koin ini terkunci.', 'forbidden');
      }

      // Use cached result if available; otherwise trigger a fresh scan
      let scan = GetCachedScan();
      if (!scan) {
        scan = await RunSpreadScan();
      }

      let matrix = scan.matrix;

      // Filter by role coin access
      if (user.role === 'FREE') {
        matrix = _.filter(matrix, (op) => FREE_COINS.has(op.coin.toLowerCase()));
      } else if (coin) {
        matrix = _.filter(matrix, (op) => op.coin === coin.toLowerCase());
      }

      if (minSpread > 0) {
        matrix = _.filter(matrix, (op) => op.netProfitPct >= minSpread);
      }

      // Sanitize scoreBreakdown for FREE and STARTER tiers to enforce security gating
      const isProOrAbove = user.role === 'PRO' || user.role === 'ELITE' || user.username === 'owner';
      let slicedMatrix = matrix.slice(0, limit);
      if (!isProOrAbove) {
        slicedMatrix = slicedMatrix.map(op => {
          const newOp = { ...op };
          delete newOp.scoreBreakdown;
          return newOp;
        });
      }

      const result = {
        total: matrix.length,
        scanTimestamp: scan.scanTimestamp,
        matrix: slicedMatrix,
      };

      return BaseResponse(c, 'Arbitrage matrix retrieved successfully', 'success', result);
    } catch (err) {
      log.error(`getMatrix error: ${err.message}`);
      return BaseResponse(c, 'Failed to compute arbitrage matrix', 'internalServerError');
    }
  },

  /**
   * GET /api/arbitrage/opportunities
   * Returns the top profitable opportunities ranked by net profit %.
   * Optional query params:
   *   - coin     : filter by specific coin
   *   - limit    : max entries (default: 20)
   *   - localOnly: 'true' to return only IDR-gateway routes
   */
  getOpportunities: async (c) => {
    try {
      const user = c.get('user') || { id: null, role: 'FREE' };
      const coin = c.req.query('coin');
      const limit = parseInt(c.req.query('limit') || '20', 10);
      const localOnly = c.req.query('localOnly') === 'true';

      if (user.role === 'FREE' && coin && !FREE_COINS.has(coin.toLowerCase())) {
        return BaseResponse(c, 'Akses terbatas untuk pengguna FREE. Koin ini terkunci.', 'forbidden');
      }

      let scan = GetCachedScan();
      if (!scan) {
        scan = await RunSpreadScan();
      }

      let opportunities = scan.topOpportunities;

      if (coin) {
        opportunities = GetOpportunitiesForCoin(coin.toLowerCase());
      }

      // Filter by role coin access
      if (user.role === 'FREE') {
        opportunities = _.filter(opportunities, (op) => FREE_COINS.has(op.coin.toLowerCase()));
      }

      if (localOnly) {
        opportunities = _.filter(opportunities, 'isLocalRoute');
      }

      // Gating opportunity count limits by tier
      let maxLimit = limit;
      if (user.role === 'FREE') {
        maxLimit = Math.min(limit, 3);
      } else if (user.role === 'STARTER') {
        maxLimit = Math.min(limit, 10);
      } else if (user.role === 'PRO') {
        maxLimit = Math.min(limit, 20);
      }

      // Sanitize scoreBreakdown for FREE and STARTER tiers to enforce security gating
      const isProOrAbove = user.role === 'PRO' || user.role === 'ELITE' || user.username === 'owner';
      let slicedOps = opportunities.slice(0, maxLimit);
      if (!isProOrAbove) {
        slicedOps = slicedOps.map(op => {
          const newOp = { ...op };
          delete newOp.scoreBreakdown;
          return newOp;
        });
      }

      const result = {
        count: Math.min(opportunities.length, maxLimit),
        scanTimestamp: scan.scanTimestamp,
        opportunities: slicedOps,
      };

      return BaseResponse(c, 'Top arbitrage opportunities retrieved', 'success', result);
    } catch (err) {
      log.error(`getOpportunities error: ${err.message}`);
      return BaseResponse(c, 'Failed to retrieve opportunities', 'internalServerError');
    }
  },

};
