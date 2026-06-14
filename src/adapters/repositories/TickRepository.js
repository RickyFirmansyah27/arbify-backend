import * as QUERIES from '../../infrastructure/database/queries.js';
import { binanceClient, withRetry } from '../../infrastructure/config/axiosClient.js';
import { Logger } from '../../infrastructure/logger/index.js';

const log = Logger.with('TickRepository');

const normalizeSymbol = (symbol) => {
  const s = symbol.toLowerCase();
  return s.endsWith('usdt') ? s : s + 'usdt';
};

export class TickRepository {
  constructor(client) {
    this.client = client;
    this.realtimeTicksStore = new Map();
    this.prepopulatePromises = new Map(); // Promise cache to prevent concurrent fetch race conditions
  }

  async insert(tick) {
    const receivedAt = new Date().toISOString();
    return await this.client.execute({
      sql: QUERIES.INSERT_TICK,
      args: [
        tick.timestamp,
        tick.symbol.toLowerCase(),
        tick.binance_price ?? null,
        tick.bybit_price ?? null,
        tick.gateio_price ?? null,
        tick.tokocrypto_price ?? null,
        tick.indodax_price ?? null,
        tick.reku_price ?? null,
        tick.pintu_price ?? null,
        tick.best_buy_price,
        tick.best_buy_provider,
        tick.best_sell_price,
        tick.best_sell_provider,
        tick.spread,
        tick.spread_percentage,
        receivedAt,
      ],
    });
  }

  async insertBatch(ticks) {
    if (!ticks || ticks.length === 0) {
      return { rowsAffected: 0 };
    }
    const receivedAt = new Date().toISOString();
    const operations = ticks.map((tick) => ({
      sql: QUERIES.INSERT_TICK,
      args: [
        tick.timestamp,
        tick.symbol.toLowerCase(),
        tick.binance_price ?? null,
        tick.bybit_price ?? null,
        tick.gateio_price ?? null,
        tick.tokocrypto_price ?? null,
        tick.indodax_price ?? null,
        tick.reku_price ?? null,
        tick.pintu_price ?? null,
        tick.best_buy_price,
        tick.best_buy_provider,
        tick.best_sell_price,
        tick.best_sell_provider,
        tick.spread,
        tick.spread_percentage,
        receivedAt,
      ],
    }));
    return await this.client.batch(operations, 'write');
  }

  insertRealtime(symbol, price, timestamp) {
    const sym = symbol.toLowerCase();
    const receivedAt = new Date().toISOString();
    const tick = {
      timestamp: Number(timestamp),
      symbol: sym,
      price: Number(price),
      receivedAt,
    };
    if (!this.realtimeTicksStore.has(sym)) {
      this.realtimeTicksStore.set(sym, []);
    }
    const ticks = this.realtimeTicksStore.get(sym);
    ticks.push(tick);

    // Keep max 900 ticks in-memory: 300 historical (1s klines) + ~600 live ticks buffer
    if (ticks.length > 900) {
      ticks.shift();
    }
    return { rowsAffected: 1 };
  }

  async ensurePrepopulated(symbol) {
    const sym = symbol.toLowerCase();
    const existingTicks = this.realtimeTicksStore.get(sym) || [];
    // Skip if already have enough ticks (300 = 5 min of 1s klines)
    if (existingTicks.length >= 300) {
      return;
    }
    if (this.prepopulatePromises.has(sym)) {
      return this.prepopulatePromises.get(sym);
    }

    const promise = (async () => {
      try {
        const fetchSymbol = sym.toUpperCase();
        const response = await withRetry(
          () => {
            // Fetch 300 x 1-second klines = 5 minutes of high-resolution history
            return binanceClient.get('/klines', {
              params: { symbol: fetchSymbol, interval: '1s', limit: 300 },
            });
          },
          {
            maxRetries: 3,
            baseDelayMs: 1000,
            onRetry: (error) => {
              log.debug(`Binance klines pre-population retrying for ${fetchSymbol} | ${error.message}`);
            },
          },
        );
        const klines = response.data;
        if (Array.isArray(klines)) {
          const mapped = klines.map((k) => ({
            timestamp: Number(k[0]),
            symbol: sym,
            price: parseFloat(k[4]),
            receivedAt: new Date(k[0]).toISOString(),
          }));
          const currentTicks = this.realtimeTicksStore.get(sym) || [];
          const combined = [...mapped];
          const maxKlineTime = mapped.length > 0 ? mapped[mapped.length - 1].timestamp : 0;
          for (const t of currentTicks) {
            if (t.timestamp > maxKlineTime) {
              combined.push(t);
            }
          }
          // Keep max 900 ticks: 300 historical + ~600 live buffer
          const pruned = combined.slice(-900);
          this.realtimeTicksStore.set(sym, pruned);
          log.info(`Pre-populated ${pruned.length} ticks for ${fetchSymbol} from Binance REST API (1s interval).`);
        } else {
          log.warn(`Invalid response format from Binance klines for ${fetchSymbol}`);
        }
      } catch (err) {
        log.error(`Failed to pre-populate ticks for ${sym} from Binance API: ${err.message}`);
        this.prepopulatePromises.delete(sym); // delete on failure to retry next time
      }
    })();

    this.prepopulatePromises.set(sym, promise);
    return promise;
  }

  async queryHistory(symbol, durationSeconds = 86400) {
    const sym = symbol.toLowerCase();
    await this.ensurePrepopulated(sym);
    const latestTick = this.queryLatestRealtime(sym);
    const referenceTime = latestTick ? Number(latestTick.timestamp) : Date.now();
    const cutoff = referenceTime - durationSeconds * 1000;
    const ticks = this.realtimeTicksStore.get(sym) || [];
    
    const firstGeIndex = ticks.findIndex((t) => t.timestamp >= cutoff);
    if (firstGeIndex === -1) {
      return [];
    }
    if (firstGeIndex > 0) {
      return ticks.slice(firstGeIndex - 1);
    }
    return ticks.slice(firstGeIndex);
  }

  queryLatestRealtime(symbol) {
    const sym = symbol.toLowerCase();
    const ticks = this.realtimeTicksStore.get(sym);
    if (!ticks || ticks.length === 0) {
      return null;
    }
    return ticks[ticks.length - 1];
  }

  async queryStats(symbol, windowSeconds = 172800) {
    const sym = symbol.toLowerCase();
    await this.ensurePrepopulated(sym);
    const latestTick = this.queryLatestRealtime(sym);
    const referenceTime = latestTick ? Number(latestTick.timestamp) : Date.now();
    const cutoff = referenceTime - windowSeconds * 1000;
    const ticks = this.realtimeTicksStore.get(sym) || [];
    const filtered = ticks.filter((t) => t.timestamp >= cutoff);
    if (filtered.length === 0) {
      return { symbol: symbol.toUpperCase(), min: 0, max: 0, average: 0, count: 0 };
    }
    let min = filtered[0].price;
    let max = filtered[0].price;
    let sum = 0;
    for (const t of filtered) {
      if (t.price < min) { min = t.price; }
      if (t.price > max) { max = t.price; }
      sum += t.price;
    }
    const average = sum / filtered.length;
    return {
      symbol: symbol.toUpperCase(),
      min,
      max,
      average: Number(average.toFixed(2)),
      count: filtered.length,
    };
  }

  async queryLedger(symbol = 'all', durationSeconds = 172800, page = 1, pageSize = 20) {
    const sym = symbol.toLowerCase();
    const cutoff = new Date(Date.now() - durationSeconds * 1000).toISOString();
    const offset = (page - 1) * pageSize;
    if (sym === 'all') {
      const ticksRes = await this.client.execute({
        sql: QUERIES.GET_LEDGER_ALL,
        args: [cutoff, pageSize, offset],
      });
      const countRes = await this.client.execute({
        sql: QUERIES.GET_LEDGER_COUNT_ALL,
        args: [cutoff],
      });
      const ticks = ticksRes.rows;
      const total = Number(countRes.rows[0]?.total ?? 0);
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      return { ticks, total, page, pageSize, totalPages };
    }
    const ticksRes = await this.client.execute({
      sql: QUERIES.GET_LEDGER_BY_SYMBOL,
      args: [sym, cutoff, pageSize, offset],
    });
    const countRes = await this.client.execute({
      sql: QUERIES.GET_LEDGER_COUNT_BY_SYMBOL,
      args: [sym, cutoff],
    });
    const ticks = ticksRes.rows;
    const total = Number(countRes.rows[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return { ticks, total, page, pageSize, totalPages };
  }

  async deleteOlderThan(durationSeconds = 172800) {
    const cutoff = new Date(Date.now() - durationSeconds * 1000).toISOString();
    return await this.client.execute({
      sql: QUERIES.DELETE_OLD_TICKS,
      args: [cutoff],
    });
  }

  async getForHeatmap(symbol, lookbackDays, buyExchange, sellExchange) {
    const sym = normalizeSymbol(symbol);
    const cutoff = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString();
    const allowed = ['binance', 'bybit', 'gateio', 'tokocrypto', 'indodax', 'reku', 'pintu'];
    const buyCol = allowed.includes(buyExchange?.toLowerCase()) ? `${buyExchange.toLowerCase()}_price` : null;
    const sellCol = allowed.includes(sellExchange?.toLowerCase()) ? `${sellExchange.toLowerCase()}_price` : null;
    if (!buyCol || !sellCol) {
      throw new Error('Invalid buyExchange or sellExchange');
    }
    const selectCols = buyCol === sellCol ? `timestamp, ${buyCol}` : `timestamp, ${buyCol}, ${sellCol}`;
    const res = await this.client.execute({
      sql: `
        SELECT ${selectCols}
        FROM price_ticks
        WHERE symbol = ? AND timestamp >= ? AND ${buyCol} IS NOT NULL AND ${buyCol} > 0 AND ${sellCol} IS NOT NULL AND ${sellCol} > 0
        ORDER BY timestamp ASC
        LIMIT 2000
      `,
      args: [sym, cutoff],
    });
    return res.rows;
  }

  async getBestTimeAnalytics(symbol, lookbackDays = 7) {
    const sym = normalizeSymbol(symbol);
    const cutoff = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString();
    const res = await this.client.execute({
      sql: QUERIES.GET_BEST_TIME_ANALYTICS,
      args: [sym, cutoff],
    });
    // GET_BEST_TIME_ANALYTICS groups by hour+day_of_week → max 168 rows (24h × 7d)
    // No additional limit needed since aggregation already caps the output
    return res.rows;
  }

  async queryLeaderboardRoutes(lookbackHours = 24) {
    const cutoff = new Date(Date.now() - lookbackHours * 60 * 60 * 1000).toISOString();
    const res = await this.client.execute({
      sql: QUERIES.GET_LEADERBOARD_ROUTES,
      args: [cutoff],
    });
    return res.rows;
  }

  async queryLeaderboardCoins(lookbackHours = 24) {
    const cutoff = new Date(Date.now() - lookbackHours * 60 * 60 * 1000).toISOString();
    const res = await this.client.execute({
      sql: QUERIES.GET_LEADERBOARD_COINS,
      args: [cutoff],
    });
    return res.rows;
  }

  clearRealtimeStore() {
    this.realtimeTicksStore.clear();
    this.prepopulatePromises.clear();
  }

  async checkHealth() {
    try {
      const result = await this.client.execute(QUERIES.CHECK_VERSION);
      return !!(result && result.rows[0]);
    } catch {
      return false;
    }
  }
}
