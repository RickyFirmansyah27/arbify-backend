import { createClient } from '@libsql/client';
import * as QUERIES from '../queries/dbQueries.js';
import { config } from '../config/globalConfig.js';
import { binanceClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('DbService');

/**
 * Normalize a symbol string: lowercase and ensure it ends with 'usdt'.
 * @param {string} symbol
 * @returns {string}
 */
const normalizeSymbol = (symbol) => {
  const s = symbol.toLowerCase();
  return s.endsWith('usdt') ? s : s + 'usdt';
};

const client = createClient({
  url: config.db.url,
  authToken: config.db.authToken,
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
      received_at,
    ],
  });
};

/**
 * Safe migration: add local exchange price columns to existing databases.
 * SQLite does not support IF NOT EXISTS on ALTER TABLE, so we catch
 * "duplicate column" errors silently.
 */
export const RunMigration = async () => {
  for (const sql of QUERIES.MIGRATE_ADD_LOCAL_PRICES) {
    try {
      await client.execute(sql);
      log.info(`Migration applied: ${sql.trim().substring(0, 60)}...`);
    } catch (err) {
      const msg = /** @type {any} */ (err).message ?? '';
      // Ignore "duplicate column name" — means migration already ran
      if (!msg.toLowerCase().includes('duplicate column')) {
        log.warn(`Migration skipped (already applied or error): ${msg}`);
      }
    }
  }

  // Clean up any rules with NULL user_id by updating them to 1
  try {
    const res = await client.execute('UPDATE rules SET user_id = 1 WHERE user_id IS NULL');
    if (res.rowsAffected > 0) {
      log.info(`Migration: Cleaned up ${res.rowsAffected} rules with NULL user_id to 1.`);
    }
  } catch (err) {
    log.warn(`Migration user_id clean up skipped: ${err.message}`);
  }

  // Create user_watchlist table if not exists
  try {
    await client.execute(`
      CREATE TABLE IF NOT EXISTS user_watchlist (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id             INTEGER NOT NULL,
        coin                TEXT    NOT NULL,
        threshold_score     INTEGER,
        created_at          TEXT    NOT NULL,
        UNIQUE(user_id, coin)
      )
    `);
    log.info('Migration: user_watchlist table verified/created.');
  } catch (err) {
    log.warn(`Migration user_watchlist failed: ${err.message}`);
  }

  // Create trade_journal table if not exists
  try {
    await client.execute(`
      CREATE TABLE IF NOT EXISTS trade_journal (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id             INTEGER NOT NULL,
        coin                TEXT    NOT NULL,
        buy_exchange        TEXT    NOT NULL,
        sell_exchange       TEXT    NOT NULL,
        capital_idr         REAL    NOT NULL,
        actual_profit_idr   REAL    NOT NULL,
        executed_at         TEXT    NOT NULL,
        notes               TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);
    log.info('Migration: trade_journal table verified/created.');
  } catch (err) {
    log.warn(`Migration trade_journal failed: ${err.message}`);
  }

  // Create whale_alerts table if not exists
  try {
    await client.execute(`
      CREATE TABLE IF NOT EXISTS whale_alerts (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp           INTEGER NOT NULL,
        emojis              TEXT,
        amount_coin         TEXT    NOT NULL,
        amount_usd          TEXT    NOT NULL,
        description         TEXT    NOT NULL,
        transaction_url     TEXT    NOT NULL,
        created_at          TEXT    NOT NULL
      )
    `);
    await client.execute(`CREATE INDEX IF NOT EXISTS idx_whale_alerts_timestamp ON whale_alerts(timestamp DESC)`);
    log.info('Migration: whale_alerts table and index verified/created.');
  } catch (err) {
    log.warn(`Migration whale_alerts failed: ${err.message}`);
  }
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

const prepopulatedSymbols = new Set();

export const ensurePrepopulatedTicks = async (symbol) => {
  const sym = symbol.toLowerCase();
  const existingTicks = realtimeTicksStore.get(sym) || [];

  if (existingTicks.length >= 10 || prepopulatedSymbols.has(sym)) {
    return;
  }

  prepopulatedSymbols.add(sym);

  try {
    const fetchSymbol = sym.toUpperCase();
    const limit = 600;

    const response = await withRetry(
      () => {
        return binanceClient.get('/klines', {
          params: { symbol: fetchSymbol, interval: '1s', limit }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Binance klines pre-population retrying for ${fetchSymbol} | ${error.message}`);
        }
      }
    );

    const klines = response.data;
    if (Array.isArray(klines)) {
      const mapped = klines.map(k => ({
        timestamp: Number(k[0]),
        symbol: sym,
        price: parseFloat(k[4]), // Close price
        received_at: new Date(k[0]).toISOString()
      }));

      const currentTicks = realtimeTicksStore.get(sym) || [];
      const combined = [...mapped];

      const maxKlineTime = mapped.length > 0 ? mapped[mapped.length - 1].timestamp : 0;
      for (const t of currentTicks) {
        if (t.timestamp > maxKlineTime) {
          combined.push(t);
        }
      }

      const cutoff = Date.now() - 7200 * 1000;
      const pruned = combined.filter(t => t.timestamp >= cutoff);

      realtimeTicksStore.set(sym, pruned);
      log.info(`Pre-populated ${pruned.length} ticks for ${fetchSymbol} from Binance REST API.`);
    } else {
      log.warn(`Invalid response format from Binance klines for ${fetchSymbol}`);
    }
  } catch (err) {
    prepopulatedSymbols.delete(sym);
    log.error(`Failed to pre-populate ticks for ${sym} from Binance API: ${err.message}`);
  }
};

export const QueryHistoryTicks = async (symbol, durationSeconds = 86400) => {
  const sym = symbol.toLowerCase();
  await ensurePrepopulatedTicks(sym);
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
  await ensurePrepopulatedTicks(sym);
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
  const sym = normalizeSymbol(symbol);
  const res = await client.execute({
    sql: QUERIES.GET_HISTORICAL_KLINES,
    args: [sym, Number(fromTimeMs), Number(toTimeMs)]
  });
  return res.rows;
};

export const GetTicksForBacktest = async (symbol, fromIso, toIso) => {
  const sym = normalizeSymbol(symbol);
  const res = await client.execute({
    sql: QUERIES.GET_TICKS_FOR_BACKTEST,
    args: [sym, fromIso, toIso]
  });
  return res.rows;
};

export const GetTicksForHeatmap = async (symbol, lookbackDays) => {
  const sym = normalizeSymbol(symbol);
  const cutoff = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString();
  const res = await client.execute({
    sql: QUERIES.GET_TICKS_FOR_HEATMAP,
    args: [sym, cutoff]
  });
  return res.rows;
};

export const GetBestTimeAnalytics = async (symbol, lookbackDays = 7) => {
  const sym = normalizeSymbol(symbol);
  const cutoff = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString();
  const res = await client.execute({
    sql: QUERIES.GET_BEST_TIME_ANALYTICS,
    args: [sym, cutoff]
  });
  return res.rows;
};

export const QueryLeaderboardRoutes = async (lookbackHours = 24) => {
  const cutoff = new Date(Date.now() - lookbackHours * 60 * 60 * 1000).toISOString();
  const res = await client.execute({
    sql: QUERIES.GET_LEADERBOARD_ROUTES,
    args: [cutoff]
  });
  return res.rows;
};

export const QueryLeaderboardCoins = async (lookbackHours = 24) => {
  const cutoff = new Date(Date.now() - lookbackHours * 60 * 60 * 1000).toISOString();
  const res = await client.execute({
    sql: QUERIES.GET_LEADERBOARD_COINS,
    args: [cutoff]
  });
  return res.rows;
};

export const CountHistoricalKlines = async (symbol) => {
  const sym = normalizeSymbol(symbol);
  const res = await client.execute({
    sql: QUERIES.COUNT_HISTORICAL_KLINES,
    args: [sym]
  });
  return res.rows[0]?.count ?? 0;
};

export const CreateRule = async (userId, rule) => {
  const created_at = new Date().toISOString();
  return await client.execute({
    sql: QUERIES.INSERT_RULE,
    args: [
      userId,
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

export const GetRulesByUser = async (userId) => {
  const res = await client.execute({
    sql: QUERIES.GET_RULES_BY_USER,
    args: [userId]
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

export const CreateUser = async (username, passwordHash, role = 'FREE') => {
  const created_at = new Date().toISOString();
  return await client.execute({
    sql: QUERIES.INSERT_USER,
    args: [username, passwordHash, role, null, null, created_at]
  });
};

export const GetUserByUsername = async (username) => {
  const res = await client.execute({
    sql: QUERIES.GET_USER_BY_USERNAME,
    args: [username]
  });
  return res.rows[0] || null;
};

export const GetUserById = async (id) => {
  const res = await client.execute({
    sql: QUERIES.GET_USER_BY_ID,
    args: [id]
  });
  return res.rows[0] || null;
};

export const GetUserByApiKey = async (apiKey) => {
  const res = await client.execute({
    sql: QUERIES.GET_USER_BY_API_KEY,
    args: [apiKey]
  });
  return res.rows[0] || null;
};

export const UpdateUserRole = async (id, role) => {
  return await client.execute({
    sql: QUERIES.UPDATE_USER_ROLE,
    args: [role, id]
  });
};

export const UpdateUserTelegramChatId = async (id, telegramChatId) => {
  return await client.execute({
    sql: QUERIES.UPDATE_USER_TELEGRAM_CHAT_ID,
    args: [telegramChatId, id]
  });
};

export const UpdateUserApiKey = async (id, apiKey) => {
  return await client.execute({
    sql: QUERIES.UPDATE_USER_API_KEY,
    args: [apiKey, id]
  });
};

export const UpdateUserOnboardingCompleted = async (id, completed) => {
  return await client.execute({
    sql: QUERIES.UPDATE_USER_ONBOARDING_COMPLETED,
    args: [completed ? 1 : 0, id]
  });
};

export const LogAffiliateClick = async (userId, exchange, coin) => {
  const clicked_at = new Date().toISOString();
  return await client.execute({
    sql: QUERIES.INSERT_AFFILIATE_CLICK,
    args: [userId || null, exchange, coin, clicked_at]
  });
};

export const AddWatchlistItem = async (userId, coin, thresholdScore = null) => {
  const created_at = new Date().toISOString();
  return await client.execute({
    sql: QUERIES.INSERT_WATCHLIST,
    args: [userId, coin.toLowerCase(), thresholdScore, created_at]
  });
};

export const GetWatchlistByUser = async (userId) => {
  const res = await client.execute({
    sql: QUERIES.GET_WATCHLIST_BY_USER,
    args: [userId]
  });
  return res.rows;
};

export const DeleteWatchlistItem = async (userId, coin) => {
  return await client.execute({
    sql: QUERIES.DELETE_WATCHLIST_ITEM,
    args: [userId, coin.toLowerCase()]
  });
};

export const UpdateWatchlistThreshold = async (userId, coin, threshold) => {
  return await client.execute({
    sql: QUERIES.UPDATE_WATCHLIST_THRESHOLD,
    args: [threshold, userId, coin.toLowerCase()]
  });
};

export const AddTradeJournalEntry = async (userId, data) => {
  const executedAt = data.executed_at || new Date().toISOString();
  return await client.execute({
    sql: QUERIES.INSERT_TRADE_JOURNAL,
    args: [
      userId,
      data.coin.toLowerCase(),
      data.buy_exchange,
      data.sell_exchange,
      Number(data.capital_idr),
      Number(data.actual_profit_idr),
      executedAt,
      data.notes ?? null
    ]
  });
};

export const GetTradeJournalEntries = async (userId) => {
  const res = await client.execute({
    sql: QUERIES.GET_TRADE_JOURNAL_BY_USER,
    args: [userId]
  });
  return res.rows;
};

export const DeleteTradeJournalEntry = async (id, userId) => {
  return await client.execute({
    sql: QUERIES.DELETE_TRADE_JOURNAL,
    args: [id, userId]
  });
};

export const GetTradeJournalStats = async (userId) => {
  const res = await client.execute({
    sql: QUERIES.GET_TRADE_JOURNAL_STATS,
    args: [userId]
  });
  return res.rows[0] || { total_trades: 0, total_capital: 0, total_profit: 0, avg_profit: 0 };
};

export const GetActiveRulesCountByUser = async (userId) => {
  const res = await client.execute({
    sql: 'SELECT COUNT(*) AS active_count FROM rules WHERE user_id = ? AND is_active = 1',
    args: [userId]
  });
  return Number(res.rows[0]?.active_count ?? 0);
};

export const InsertWhaleAlert = async (data) => {
  const createdAt = new Date().toISOString();
  return await client.execute({
    sql: QUERIES.INSERT_WHALE_ALERT,
    args: [
      Number(data.timestamp),
      data.emojis ?? '',
      data.amount_coin,
      data.amount_usd,
      data.description,
      data.transaction_url,
      createdAt
    ]
  });
};

export const GetLatestWhaleAlerts = async (limit = 30) => {
  const res = await client.execute({
    sql: QUERIES.GET_LATEST_WHALE_ALERTS,
    args: [limit]
  });
  return res.rows;
};

export const CheckWhaleAlertExists = async (transactionUrl, timestamp, amountUsd) => {
  const res = await client.execute({
    sql: QUERIES.CHECK_WHALE_ALERT_EXISTS,
    args: [transactionUrl, Number(timestamp), amountUsd]
  });
  return Number(res.rows[0]?.count ?? 0) > 0;
};

export const DeleteOldWhaleAlerts = async (retentionSeconds = 604800) => { // default 7 days retention
  const cutoff = Math.floor(Date.now() - retentionSeconds * 1000);
  return await client.execute({
    sql: QUERIES.DELETE_OLD_WHALE_ALERTS,
    args: [cutoff]
  });
};

export const GetUsersForAlerts = async () => {
  const res = await client.execute({
    sql: QUERIES.GET_USERS_FOR_ALERTS
  });
  return res.rows;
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
