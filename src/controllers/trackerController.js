import { QueryHistoryTicks, QueryDatabaseStats, QueryLedger, QueryLatestRealtimeTick } from '../service/dbService.js';
import { BaseResponse } from '../helper/baseResponse.js';

export const TrackerController = {
  getLatestPrice: async (c) => {
    const symbol = c.req.param('symbol');
    const tick = QueryLatestRealtimeTick(symbol);
    if (!tick) {
      return BaseResponse(c, 'No price tick found for this symbol', 'error', null, 404);
    }
    return BaseResponse(c, 'Successfully retrieved latest price', 'success', {
      symbol: tick.symbol.toUpperCase(),
      price: tick.price,
      timestamp: Number(tick.timestamp)
    });
  },

  getPriceHistory: async (c) => {
    const symbol = c.req.param('symbol');
    const durationParam = c.req.query('duration');
    const parsed = parseInt(durationParam, 10);
    // Since we store hourly values, let's look up to 48 hours (172800 seconds) by default.
    let duration = 172800;
    if (durationParam && !isNaN(parsed)) {
      duration = parsed;
    }
    const history = await QueryHistoryTicks(symbol, duration);
    const mappedHistory = history.map(row => ({
      ...row,
      binance_price: row.price,
      event_time: Number(row.timestamp)
    }));
    return BaseResponse(c, 'Successfully retrieved price history', 'success', mappedHistory);
  },

  getPriceStats: async (c) => {
    const symbol = c.req.param('symbol');
    const windowParam = c.req.query('window');
    const parsed = parseInt(windowParam, 10);
    let windowSeconds = 172800; // default to 48 hours for meaningful stats
    if (windowParam && !isNaN(parsed) && parsed > windowSeconds) {
      windowSeconds = parsed;
    }
    const stats = await QueryDatabaseStats(symbol, windowSeconds);
    return BaseResponse(c, 'Successfully retrieved price stats', 'success', stats);
  },

  getLedger: async (c) => {
    const symbol = c.req.query('symbol') || 'all';
    const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));
    const pageSize = Math.min(200, Math.max(1, parseInt(c.req.query('pageSize') || '20', 10)));
    // Default duration to 48 hours (172800 seconds) so it shows all historical records
    const duration = Math.max(172800, parseInt(c.req.query('duration') || '172800', 10));

    const result = QueryLedger(symbol, duration, page, pageSize);
    return BaseResponse(c, 'Successfully retrieved tick ledger', 'success', result);
  },
};
