import { QueryHistoryTicks, QueryDatabaseStats, QueryLedger } from '../service/dbService.js';
import { BaseResponse } from '../helper/baseResponse.js';

export const TrackerController = {
  getPriceHistory: async (c) => {
    const symbol = c.req.param('symbol');
    const durationParam = c.req.query('duration');
    const parsed = parseInt(durationParam, 10);
    let duration = 60;
    if (durationParam && !isNaN(parsed)) {
      duration = parsed;
    }
    const history = await QueryHistoryTicks(symbol, duration);
    return BaseResponse(c, 'Successfully retrieved price history', 'success', history);
  },

  getPriceStats: async (c) => {
    const symbol = c.req.param('symbol');
    const windowParam = c.req.query('window');
    const parsed = parseInt(windowParam, 10);
    let windowSeconds = 300;
    if (windowParam && !isNaN(parsed)) {
      windowSeconds = parsed;
    }
    const stats = await QueryDatabaseStats(symbol, windowSeconds);
    return BaseResponse(c, 'Successfully retrieved price stats', 'success', stats);
  },

  getLedger: async (c) => {
    const symbol = c.req.query('symbol') || 'all';
    const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));
    const pageSize = Math.min(200, Math.max(1, parseInt(c.req.query('pageSize') || '20', 10)));
    const duration = Math.max(60, parseInt(c.req.query('duration') || '300', 10));

    const result = QueryLedger(symbol, duration, page, pageSize);
    return BaseResponse(c, 'Successfully retrieved tick ledger', 'success', result);
  },
};
