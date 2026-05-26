import { RunSpreadScan, GetCachedScan, GetOpportunitiesForCoin } from '../service/scannerService.js';
import { BaseResponse } from '../helper/baseResponse.js';
import _ from 'lodash';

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
      const coin = c.req.query('coin');
      const minSpread = parseFloat(c.req.query('minSpread') || '0');
      const limit = parseInt(c.req.query('limit') || '100', 10);

      // Use cached result if available; otherwise trigger a fresh scan
      let scan = GetCachedScan();
      if (!scan) {
        scan = await RunSpreadScan();
      }

      let matrix = scan.matrix;

      if (coin) {
        matrix = _.filter(matrix, (op) => op.coin === coin.toLowerCase());
      }

      if (minSpread > 0) {
        matrix = _.filter(matrix, (op) => op.netProfitPct >= minSpread);
      }

      const result = {
        total: matrix.length,
        scanTimestamp: scan.scanTimestamp,
        matrix: matrix.slice(0, limit),
      };

      return BaseResponse(c, 'Arbitrage matrix retrieved successfully', 'success', result);
    } catch {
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
      const coin = c.req.query('coin');
      const limit = parseInt(c.req.query('limit') || '20', 10);
      const localOnly = c.req.query('localOnly') === 'true';

      let scan = GetCachedScan();
      if (!scan) {
        scan = await RunSpreadScan();
      }

      let opportunities = scan.topOpportunities;

      if (coin) {
        opportunities = GetOpportunitiesForCoin(coin.toLowerCase());
      }

      if (localOnly) {
        opportunities = _.filter(opportunities, 'isLocalRoute');
      }

      const result = {
        count: Math.min(opportunities.length, limit),
        scanTimestamp: scan.scanTimestamp,
        opportunities: opportunities.slice(0, limit),
      };

      return BaseResponse(c, 'Top arbitrage opportunities retrieved', 'success', result);
    } catch {
      return BaseResponse(c, 'Failed to retrieve opportunities', 'internalServerError');
    }
  },

};
