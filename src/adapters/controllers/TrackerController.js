import { QueryHistoryTicks, QueryDatabaseStats, QueryLedger, QueryLatestRealtimeTick, GetTicksForHeatmap } from '../../service/dbService.js';
import { GetCachedUSDIDR } from '../../service/aggregatorService.js';
import { BaseResponse } from '../../helper/baseResponse.js';

export const TrackerController = {
  getLatestPrice: async (c) => {
    const symbol = c.req.param('symbol');
    const tick = await QueryLatestRealtimeTick(symbol);
    if (!tick) {
      return BaseResponse(c, 'No price tick found for this symbol', 'error', null, 404);
    }
    return BaseResponse(c, 'Successfully retrieved latest price', 'success', {
      symbol: String(tick.symbol).toUpperCase(),
      price: tick.price,
      timestamp: Number(tick.timestamp)
    });
  },

  getPriceHistory: async (c) => {
    const symbol = c.req.param('symbol');
    const durationParam = c.req.query('duration');
    const parsed = parseInt(durationParam, 10);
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
    const duration = Math.max(172800, parseInt(c.req.query('duration') || '172800', 10));

    const result = await QueryLedger(symbol, duration, page, pageSize);
    return BaseResponse(c, 'Successfully retrieved tick ledger', 'success', result);
  },

  getSpreadHeatmap: async (c) => {
    const coin = c.req.query('coin');
    const buyExchange = c.req.query('buyExchange');
    const sellExchange = c.req.query('sellExchange');

    if (!coin || !buyExchange || !sellExchange) {
      return BaseResponse(c, 'Query parameters coin, buyExchange, and sellExchange are required.', 'error', null, 400);
    }

    const symbol = (coin + 'usdt').toLowerCase();
    const user = c.get('user'); // populated by optionalAuth middleware
    const role = user?.role || 'FREE';

    // Tier lookback limits
    let lookbackDays = 0;
    let roleLocked = false;

    if (role === 'ELITE') {
      lookbackDays = 90;
    }
    if (role === 'PRO') {
      lookbackDays = 30;
    }
    if (role === 'STARTER') {
      lookbackDays = 7;
    }
    if (role !== 'ELITE' && role !== 'PRO' && role !== 'STARTER') {
      // FREE / Guest: role is locked, send mock teaser data
      roleLocked = true;
    }

    const usdIdrRate = GetCachedUSDIDR();

    if (roleLocked) {
      // Generate a beautiful, premium mock teaser heatmap grid for upselling
      // 7 days (Sunday=0 to Saturday=6) x 24 hours (0-23)
      const mockGrid = [];
      for (let day = 0; day < 7; day++) {
        const row = [];
        for (let hour = 0; hour < 24; hour++) {
          // Create some interesting wave/spread patterns that look realistic
          // Larger spreads on weekends (day === 0 or day === 6) and night/early morning hours (hour <= 4 or hour >= 20)
          let mockSpread = 0.15; // baseline
          
          if (day === 0 || day === 6) {
            mockSpread += 0.45; // weekend spread
          }
          if (hour <= 4 || hour >= 20) {
            mockSpread += 0.65; // off-hours spread
          }
          
          // Add some pseudo-random noise
          mockSpread += Math.sin(day + hour) * 0.22;
          mockSpread = Math.max(0.02, parseFloat(mockSpread.toFixed(4)));

          row.push({
            median: mockSpread,
            count: 14 // standard tick count
          });
        }
        mockGrid.push(row);
      }

      return BaseResponse(c, 'FREE Tier Teaser Heatmap loaded successfully', 'success', {
        roleLocked: true,
        lookbackDays: 0,
        grid: mockGrid,
        bestWindow: {
          day: 6, // Sabtu
          hour: 22, // 22:00
          median: 1.45
        }
      });
    }

    try {
      const ticks = await GetTicksForHeatmap(symbol, lookbackDays, buyExchange, sellExchange);
      
      // Initialize a 7 x 24 grid array of arrays to collect spreads for median calculation
      // days: 0-6 (0=Sunday, 1=Monday, ..., 6=Saturday)
      const gridRaw = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => []));

      const getExchangePriceInUSD = (tick, ex) => {
        const price = tick[`${ex}_price`] || null;
        if (!price || price <= 0) {
          return null;
        }
        if (['indodax', 'reku', 'pintu'].includes(ex)) {
          return price / usdIdrRate;
        }
        return price;
      };

      for (const tick of ticks) {
        const d = new Date(tick.timestamp);
        // Note: d.getDay() is 0=Sunday, 1=Monday, ..., 6=Saturday
        const day = d.getDay();
        const hour = d.getHours();

        const buyPrice = getExchangePriceInUSD(tick, buyExchange.toLowerCase());
        const sellPrice = getExchangePriceInUSD(tick, sellExchange.toLowerCase());

        if (buyPrice && buyPrice > 0 && sellPrice && sellPrice > 0) {
          const spreadPct = ((sellPrice - buyPrice) / buyPrice) * 100;
          gridRaw[day][hour].push(spreadPct);
        }
      }

      // Compute medians for all 168 cells
      let bestDay = 1;
      let bestHour = 12;
      let maxMedian = -999;

      const finalGrid = gridRaw.map((dayData, dayIndex) => {
        return dayData.map((hourData, hourIndex) => {
          if (hourData.length === 0) {
            return { median: 0, count: 0 };
          }
          // Sort to find median
          const sorted = [...hourData].sort((a, b) => a - b);
          const mid = Math.floor(sorted.length / 2);
          const median = sorted.length % 2 !== 0 
            ? sorted[mid] 
            : (sorted[mid - 1] + sorted[mid]) / 2;

          const medianRounded = parseFloat(median.toFixed(4));
          
          if (medianRounded > maxMedian) {
            maxMedian = medianRounded;
            bestDay = dayIndex;
            bestHour = hourIndex;
          }

          return {
            median: medianRounded,
            count: hourData.length
          };
        });
      });

      return BaseResponse(c, 'Spread Heatmap loaded successfully', 'success', {
        roleLocked: false,
        lookbackDays,
        grid: finalGrid,
        bestWindow: maxMedian !== -999 ? {
          day: bestDay,
          hour: bestHour,
          median: maxMedian
        } : null
      });
    } catch (err) {
      return BaseResponse(c, `Failed to load heatmap: ${err.message}`, 'error', null, 500);
    }
  },
};
