import Database from 'better-sqlite3';
import path from 'node:path';
import { config } from '../config/globalConfig.js';
import * as QUERIES from '../queries/dbQueries.js';

const dbPath = path.resolve(config.db.path);
const db = new Database(dbPath);

// Initialize database schema
db.exec(QUERIES.DROP_AND_CREATE_TABLES);

// ─── Prepared statements ──────────────────────────────────────────────────────

const stmtInsert = db.prepare(QUERIES.INSERT_TICK);
const stmtStats = db.prepare(QUERIES.GET_PRICE_STATS);
const stmtLedgerSymbol = db.prepare(QUERIES.GET_LEDGER_BY_SYMBOL);
const stmtLedgerAll = db.prepare(QUERIES.GET_LEDGER_ALL);
const stmtLedgerCountSymbol = db.prepare(QUERIES.GET_LEDGER_COUNT_BY_SYMBOL);
const stmtLedgerCountAll = db.prepare(QUERIES.GET_LEDGER_COUNT_ALL);
const stmtDeleteOld = db.prepare(QUERIES.DELETE_OLD_TICKS);

// Realtime-specific prepared statements
const stmtInsertRealtime = db.prepare(QUERIES.INSERT_REALTIME_TICK);
const stmtRealtimeHistory = db.prepare(QUERIES.GET_REALTIME_HISTORY);
const stmtDeleteOldRealtime = db.prepare(QUERIES.DELETE_OLD_REALTIME_TICKS);
const stmtLatestRealtime = db.prepare(QUERIES.GET_LATEST_REALTIME_TICK);

// ─── Public API ───────────────────────────────────────────────────────────────

// Insert a single normalized historical tick.
export const InsertTick = (tick) => {
  const received_at = new Date().toISOString();
  return stmtInsert.run(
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
    received_at
  );
};

// Insert a high-frequency real-time WebSocket stream tick.
export const InsertRealtimeTick = (symbol, price, timestamp) => {
  const received_at = new Date().toISOString();
  return stmtInsertRealtime.run(
    Number(timestamp),
    symbol.toLowerCase(),
    Number(price),
    received_at
  );
};

// Return all ticks for a symbol within the last durationSeconds seconds.
// For live SSE streaming charts, we pull from high-frequency realtime_ticks.
export const QueryHistoryTicks = (symbol, durationSeconds = 86400) => {
  const cutoff = Date.now() - durationSeconds * 1000;
  const sym = symbol.toLowerCase();
  return stmtRealtimeHistory.all(sym, cutoff);
};

// Return the latest real-time tick for a symbol.
export const QueryLatestRealtimeTick = (symbol) => {
  const sym = symbol.toLowerCase();
  return stmtLatestRealtime.get(sym);
};

// Return min / max / avg / count over the last windowSeconds seconds for realtime_ticks.
export const QueryDatabaseStats = (symbol, windowSeconds = 172800) => {
  const sym = symbol.toLowerCase();
  const cutoff = Date.now() - windowSeconds * 1000;
  const row = stmtStats.get(sym, cutoff);

  if (!row) {
    return { symbol: symbol.toUpperCase(), min: 0, max: 0, average: 0, count: 0 };
  }
  if (row.totalTicks === 0) {
    return { symbol: symbol.toUpperCase(), min: 0, max: 0, average: 0, count: 0 };
  }

  return {
    symbol: symbol.toUpperCase(),
    min: row.minPrice ?? 0,
    max: row.maxPrice ?? 0,
    average: row.avgPrice ? Number((row.avgPrice).toFixed(2)) : 0,
    count: row.totalTicks,
  };
};

// Paginated tick ledger.
// Returns { ticks, total, page, pageSize, totalPages }
export const QueryLedger = (symbol = 'all', durationSeconds = 172800, page = 1, pageSize = 20) => {
  const sym = symbol.toLowerCase();
  const cutoff = new Date(Date.now() - durationSeconds * 1000).toISOString();
  const offset = (page - 1) * pageSize;

  if (sym === 'all') {
    const ticks = stmtLedgerAll.all(cutoff, pageSize, offset);
    const countRow = stmtLedgerCountAll.get(cutoff);
    const total = countRow?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return { ticks, total, page, pageSize, totalPages };
  }

  const ticks = stmtLedgerSymbol.all(sym, cutoff, pageSize, offset);
  const countRow = stmtLedgerCountSymbol.get(sym, cutoff);
  const total = countRow?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return { ticks, total, page, pageSize, totalPages };
};

// Delete ticks older than durationSeconds seconds from price_ticks.
export const DeleteOlderTicks = (durationSeconds = 604800) => {
  const cutoff = new Date(Date.now() - durationSeconds * 1000).toISOString();
  return stmtDeleteOld.run(cutoff);
};

// Delete ticks older than durationSeconds seconds from realtime_ticks (keep 2 hours by default).
export const DeleteOlderRealtimeTicks = (durationSeconds = 7200) => {
  const cutoff = Date.now() - durationSeconds * 1000;
  return stmtDeleteOldRealtime.run(cutoff);
};

// Rolling-window cleanup — runs every cleanupIntervalMs
globalThis.setInterval(() => {
  DeleteOlderTicks();
  DeleteOlderRealtimeTicks();
}, config.db.cleanupIntervalMs);

// ─── Health check ─────────────────────────────────────────────────────────────

export const checkDbHealth = () => {
  const result = db.prepare(QUERIES.CHECK_VERSION).get();
  if (!result) {
    return false;
  }
  return true;
};
