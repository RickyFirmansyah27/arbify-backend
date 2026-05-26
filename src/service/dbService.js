import { createClient } from '@libsql/client';
import * as QUERIES from '../queries/dbQueries.js';

const client = createClient({
  url: process.env.TURSO_DATABASE_URL || 'file:local.db',
  authToken: process.env.TURSO_AUTH_TOKEN,
});

// In-memory store for realtime ticks to avoid Turso cloud database write/read overload
const realtimeTicksStore = new Map(); // symbol -> Array of { timestamp, symbol, price, received_at }

export const InsertTick = async (tick) => {
  const received_at = new Date().toISOString();
  return await client.execute({
    sql: QUERIES.INSERT_TICK,
    args: [
      tick.timestamp,
      tick.symbol.toLowerCase(),
      tick.binance_price ?? null,
      tick.coincap_price ?? null,
      tick.coingecko_price ?? null,
      tick.best_buy_price,
      tick.best_buy_provider,
      tick.best_sell_price,
      tick.best_sell_provider,
      tick.spread,
      tick.spread_percentage,
      received_at,
    ],
  });
};

export const InsertRealtimeTick = async (symbol, price, timestamp) => {
  const sym = symbol.toLowerCase();
  const received_at = new Date().toISOString();
  const tick = {
    timestamp: Number(timestamp),
    symbol: sym,
    price: Number(price),
    received_at,
  };

  if (!realtimeTicksStore.has(sym)) {
    realtimeTicksStore.set(sym, []);
  }
  const ticks = realtimeTicksStore.get(sym);
  ticks.push(tick);

  // Keep only the last 2 hours (7200 seconds) of ticks to limit RAM usage
  const cutoff = Date.now() - 7200 * 1000;
  while (ticks.length > 0 && ticks[0].timestamp < cutoff) {
    ticks.shift();
  }

  return { rowsAffected: 1 };
};

export const QueryHistoryTicks = async (symbol, durationSeconds = 86400) => {
  const sym = symbol.toLowerCase();
  const latestTick = await QueryLatestRealtimeTick(sym);
  const referenceTime = latestTick ? Number(latestTick.timestamp) : Date.now();
  const cutoff = referenceTime - durationSeconds * 1000;

  const ticks = realtimeTicksStore.get(sym) || [];
  return ticks.filter(t => t.timestamp >= cutoff);
};

export const QueryLatestRealtimeTick = async (symbol) => {
  const sym = symbol.toLowerCase();
  const ticks = realtimeTicksStore.get(sym);
  if (!ticks || ticks.length === 0) {
    return null;
  }
  return ticks[ticks.length - 1];
};

export const QueryDatabaseStats = async (symbol, windowSeconds = 172800) => {
  const sym = symbol.toLowerCase();
  const latestTick = await QueryLatestRealtimeTick(sym);
  const referenceTime = latestTick ? Number(latestTick.timestamp) : Date.now();
  const cutoff = referenceTime - windowSeconds * 1000;

  const ticks = realtimeTicksStore.get(sym) || [];
  const filtered = ticks.filter(t => t.timestamp >= cutoff);

  if (filtered.length === 0) {
    return { symbol: symbol.toUpperCase(), min: 0, max: 0, average: 0, count: 0 };
  }

  let min = filtered[0].price;
  let max = filtered[0].price;
  let sum = 0;

  for (const t of filtered) {
    if (t.price < min) min = t.price;
    if (t.price > max) max = t.price;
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
};

export const QueryLedger = async (symbol = 'all', durationSeconds = 172800, page = 1, pageSize = 20) => {
  const sym = symbol.toLowerCase();
  const cutoff = new Date(Date.now() - durationSeconds * 1000).toISOString();
  const offset = (page - 1) * pageSize;

  if (sym === 'all') {
    const ticksRes = await client.execute({
      sql: QUERIES.GET_LEDGER_ALL,
      args: [cutoff, pageSize, offset],
    });
    const countRes = await client.execute({
      sql: QUERIES.GET_LEDGER_COUNT_ALL,
      args: [cutoff],
    });
    const ticks = ticksRes.rows;
    const total = Number(countRes.rows[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return { ticks, total, page, pageSize, totalPages };
  }

  const ticksRes = await client.execute({
    sql: QUERIES.GET_LEDGER_BY_SYMBOL,
    args: [sym, cutoff, pageSize, offset],
  });
  const countRes = await client.execute({
    sql: QUERIES.GET_LEDGER_COUNT_BY_SYMBOL,
    args: [sym, cutoff],
  });
  const ticks = ticksRes.rows;
  const total = Number(countRes.rows[0]?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return { ticks, total, page, pageSize, totalPages };
};

export const DeleteOlderTicks = async (durationSeconds = 172800) => {
  const cutoff = new Date(Date.now() - durationSeconds * 1000).toISOString();
  return await client.execute({
    sql: QUERIES.DELETE_OLD_TICKS,
    args: [cutoff],
  });
};

export const DeleteOlderRealtimeTicks = async (durationSeconds = 7200) => {
  const cutoff = Date.now() - durationSeconds * 1000;
  for (const [sym, ticks] of realtimeTicksStore.entries()) {
    while (ticks.length > 0 && ticks[0].timestamp < cutoff) {
      ticks.shift();
    }
  }
  return { rowsAffected: 0 };
};

export const DeleteOlderHistoricalKlines = async (durationSeconds = 5184000) => {
  const cutoff = Date.now() - durationSeconds * 1000;
  return await client.execute({
    sql: QUERIES.DELETE_OLD_HISTORICAL_KLINES,
    args: [cutoff],
  });
};

// ─── Tema 4: Rule Engine & Backtester Public API ──────────────────────────────

export const InsertHistoricalKline = async (symbol, openTime, openPrice, highPrice, lowPrice, closePrice, volume, closeTime) => {
  return await client.execute({
    sql: QUERIES.INSERT_HISTORICAL_KLINE,
    args: [
      symbol.toLowerCase(),
      Number(openTime),
      Number(openPrice),
      Number(highPrice),
      Number(lowPrice),
      Number(closePrice),
      Number(volume),
      Number(closeTime)
    ]
  });
};

export const GetHistoricalKlines = async (symbol, fromTimeMs, toTimeMs) => {
  let sym = symbol.toLowerCase();
  if (!sym.endsWith('usdt')) {
    sym += 'usdt';
  }
  const res = await client.execute({
    sql: QUERIES.GET_HISTORICAL_KLINES,
    args: [sym, Number(fromTimeMs), Number(toTimeMs)]
  });
  return res.rows;
};

export const CountHistoricalKlines = async (symbol) => {
  let sym = symbol.toLowerCase();
  if (!sym.endsWith('usdt')) {
    sym += 'usdt';
  }
  const res = await client.execute({
    sql: QUERIES.COUNT_HISTORICAL_KLINES,
    args: [sym]
  });
  return res.rows[0]?.count ?? 0;
};

export const CreateRule = async (rule) => {
  const created_at = new Date().toISOString();
  return await client.execute({
    sql: QUERIES.INSERT_RULE,
    args: [
      rule.name,
      rule.symbol.toLowerCase(),
      rule.rule_type,
      Number(rule.threshold),
      Number(rule.time_window_hours),
      rule.is_active ?? 1,
      created_at
    ]
  });
};

export const GetRules = async () => {
  const res = await client.execute({
    sql: QUERIES.GET_ALL_RULES
  });
  return res.rows;
};

export const GetRuleById = async (id) => {
  const res = await client.execute({
    sql: QUERIES.GET_RULE_BY_ID,
    args: [id]
  });
  return res.rows[0] || null;
};

export const UpdateRule = async (id, updates) => {
  return await client.execute({
    sql: QUERIES.UPDATE_RULE,
    args: [
      updates.name,
      updates.symbol.toLowerCase(),
      updates.rule_type,
      Number(updates.threshold),
      Number(updates.time_window_hours),
      updates.is_active ?? 1,
      id
    ]
  });
};

export const DeleteRule = async (id) => {
  return await client.execute({
    sql: QUERIES.DELETE_RULE,
    args: [id]
  });
};

export const checkDbHealth = async () => {
  try {
    const result = await client.execute(QUERIES.CHECK_VERSION);
    if (!result.rows[0]) {
      return false;
    }

    const statements = QUERIES.DROP_AND_CREATE_TABLES
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    await client.batch(statements, 'write');
    return true;
  } catch {
    return false;
  }
};
