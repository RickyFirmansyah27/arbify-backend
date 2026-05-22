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
const stmtHistorySymbol = db.prepare(QUERIES.GET_HISTORY_BY_SYMBOL);
const stmtHistoryAll = db.prepare(QUERIES.GET_HISTORY_ALL);
const stmtStats = db.prepare(QUERIES.GET_PRICE_STATS);
const stmtLedgerSymbol = db.prepare(QUERIES.GET_LEDGER_BY_SYMBOL);
const stmtLedgerAll = db.prepare(QUERIES.GET_LEDGER_ALL);
const stmtLedgerCountSymbol = db.prepare(QUERIES.GET_LEDGER_COUNT_BY_SYMBOL);
const stmtLedgerCountAll = db.prepare(QUERIES.GET_LEDGER_COUNT_ALL);
const stmtDeleteOld = db.prepare(QUERIES.DELETE_OLD_TICKS);

// ─── Public API ───────────────────────────────────────────────────────────────

// Insert a single Binance WebSocket tick.
export const InsertTick = (symbol, binancePrice, eventTime) => {
  const received_at = new Date().toISOString();
  return stmtInsert.run(symbol.toLowerCase(), binancePrice, eventTime, received_at);
};

// Return all ticks for a symbol within the last durationSeconds seconds.
// Used by GET /api/price/:symbol/history?duration=N
// Pass symbol = "all" to get every symbol.
export const QueryHistoryTicks = (symbol, durationSeconds = 300) => {
  const cutoff = new Date(Date.now() - durationSeconds * 1000).toISOString();
  const sym = symbol.toLowerCase();
  if (sym === 'all') {
    return stmtHistoryAll.all(cutoff);
  }
  return stmtHistorySymbol.all(sym, cutoff);
};

// Return min / max / avg / count over the last windowSeconds seconds.
// Used by GET /api/stats/:symbol?window=N
export const QueryDatabaseStats = (symbol, windowSeconds = 300) => {
  const sym = symbol.toLowerCase();
  const cutoff = new Date(Date.now() - windowSeconds * 1000).toISOString();
  const row = stmtStats.get(sym, cutoff);

  if (!row) {
    return { symbol: symbol.toUpperCase(), min: 0, max: 0, average: 0, count: 0 };
  }
  if (row.totalTicks === 0) {
    return { symbol: symbol.toUpperCase(), min: 0, max: 0, average: 0, count: 0 };
  }

  return {
    symbol: symbol.toUpperCase(),
    min: row.minPrice,
    max: row.maxPrice,
    average: Number((row.avgPrice).toFixed(2)),
    count: row.totalTicks,
  };
};

// Paginated tick ledger.
// Used by the analytics dashboard (Tema 5).
// Returns { ticks, total, page, pageSize, totalPages }
export const QueryLedger = (symbol = 'all', durationSeconds = 300, page = 1, pageSize = 20) => {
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

// Delete ticks older than durationSeconds seconds.
// Called on a recurring interval to maintain the rolling window.
export const DeleteOlderTicks = (durationSeconds = 300) => {
  const cutoff = new Date(Date.now() - durationSeconds * 1000).toISOString();
  return stmtDeleteOld.run(cutoff);
};

// Rolling-window cleanup — runs every cleanupIntervalMs
globalThis.setInterval(() => {
  DeleteOlderTicks(config.db.historyWindowSeconds);
}, config.db.cleanupIntervalMs);

// ─── Health check ─────────────────────────────────────────────────────────────

export const testDbConnection = () => {
  const result = db.prepare(QUERIES.TEST_CONNECTION).get();
  if (!result) {
    return false;
  }
  return true;
};
