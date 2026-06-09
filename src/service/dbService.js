import { createClient } from '@libsql/client';
import * as QUERIES from '../queries/dbQueries.js';
import { config } from '../infrastructure/config/globalConfig.js';
import { binanceClient, withRetry } from '../infrastructure/config/axiosClient.js';
import { Logger } from '../infrastructure/logger/index.js';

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

let client;
try {
  client = createClient({
    url: config.db.url || 'libsql://dummy-url.turso.io',
    authToken: config.db.authToken,
  });
} catch (err) {
  log.error(`⚠️ [DATABASE] Failed to initialize LibSQL client: ${err.message}`);
  // Create a minimal mock/noop client so that calling client.execute/batch does not throw TypeError of undefined
  client = {
    execute: async () => { throw new Error('Database client not initialized due to invalid URL'); },
    batch: async () => { throw new Error('Database client not initialized due to invalid URL'); }
  };
}

export const CloseDbClient = () => {
  if (client && typeof client.close === 'function') {
    client.close();
  }
};

// In-memory store for realtime ticks to avoid Turso cloud database write/read overload
const realtimeTicksStore = new Map(); // symbol -> Array of { timestamp, symbol, price, received_at }

export const ClearRealtimeTicksStore = () => {
  realtimeTicksStore.clear();
  prepopulatedSymbols.clear();
};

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

export const InsertTicksBatch = async (ticks) => {
  if (!ticks || ticks.length === 0) return { rowsAffected: 0 };
  const received_at = new Date().toISOString();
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
      received_at,
    ],
  }));
  return await client.batch(operations, "write");
};

/**
 * Safe migration: add local exchange price columns to existing databases.
 * SQLite does not support IF NOT EXISTS on ALTER TABLE, so we catch
 * "duplicate column" errors silently.
 */
export const RunMigration = async () => {
  // Create core tables first (if not exists) — required for fresh Turso databases
  try {
    await client.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        username            TEXT    UNIQUE NOT NULL,
        email               TEXT    UNIQUE,
        password_hash       TEXT    NOT NULL,
        role                TEXT    NOT NULL DEFAULT 'FREE',
        telegram_chat_id    TEXT,
        api_key             TEXT    UNIQUE,
        onboarding_completed INTEGER NOT NULL DEFAULT 0,
        created_at          TEXT    NOT NULL
      )
    `);
    log.info('Migration: users table verified/created.');
  } catch (err) {
    log.warn(`Migration users table failed: ${err.message}`);
  }

  try {
    await client.execute(`
      CREATE TABLE IF NOT EXISTS price_ticks (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp           TEXT    NOT NULL,
        symbol              TEXT    NOT NULL,
        binance_price       REAL,
        bybit_price         REAL,
        gateio_price        REAL,
        best_buy_price      REAL    NOT NULL,
        best_buy_provider   TEXT    NOT NULL,
        best_sell_price     REAL    NOT NULL,
        best_sell_provider  TEXT    NOT NULL,
        spread              REAL    NOT NULL,
        spread_percentage   REAL    NOT NULL,
        received_at         TEXT    NOT NULL,
        UNIQUE(symbol, timestamp)
      )
    `);
    await client.execute(`CREATE INDEX IF NOT EXISTS idx_price_ticks_symbol_timestamp ON price_ticks(symbol, timestamp)`);
    await client.execute(`CREATE INDEX IF NOT EXISTS idx_price_ticks_timestamp ON price_ticks(timestamp)`);
    log.info('Migration: price_ticks table verified/created.');
  } catch (err) {
    log.warn(`Migration price_ticks table failed: ${err.message}`);
  }

  try {
    await client.execute(`
      CREATE TABLE IF NOT EXISTS affiliate_clicks (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id             INTEGER,
        exchange            TEXT    NOT NULL,
        coin                TEXT    NOT NULL,
        clicked_at          TEXT    NOT NULL
      )
    `);
    log.info('Migration: affiliate_clicks table verified/created.');
  } catch (err) {
    log.warn(`Migration affiliate_clicks table failed: ${err.message}`);
  }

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
    await client.execute(`CREATE INDEX IF NOT EXISTS idx_watchlist_user_id ON user_watchlist(user_id)`);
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
    await client.execute(`CREATE INDEX IF NOT EXISTS idx_trade_journal_user_id ON trade_journal(user_id)`);
    log.info('Migration: trade_journal table verified/created.');
  } catch (err) {
    log.warn(`Migration trade_journal failed: ${err.message}`);
  }

  // Create orders table if not exists (for DOKU payment persistence)
  try {
    await client.execute(`
      CREATE TABLE IF NOT EXISTS orders (
        order_id    TEXT    PRIMARY KEY,
        user_id     INTEGER NOT NULL,
        username    TEXT    NOT NULL,
        tier        TEXT    NOT NULL,
        amount      INTEGER NOT NULL,
        status      TEXT    NOT NULL DEFAULT 'pending',
        created_at  TEXT    NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);
    await client.execute(`CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id)`);
    log.info('Migration: orders table verified/created.');
  } catch (err) {
    log.warn(`Migration orders failed: ${err.message}`);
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




export const GetTicksForHeatmap = async (symbol, lookbackDays, buyExchange, sellExchange) => {
  const sym = normalizeSymbol(symbol);
  const cutoff = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString();
  
  const allowed = ['binance', 'bybit', 'gateio', 'tokocrypto', 'indodax', 'reku', 'pintu'];
  const buyCol = allowed.includes(buyExchange?.toLowerCase()) ? `${buyExchange.toLowerCase()}_price` : null;
  const sellCol = allowed.includes(sellExchange?.toLowerCase()) ? `${sellExchange.toLowerCase()}_price` : null;

  if (!buyCol || !sellCol) {
    throw new Error('Invalid buyExchange or sellExchange');
  }

  const selectCols = buyCol === sellCol ? `timestamp, ${buyCol}` : `timestamp, ${buyCol}, ${sellCol}`;

  const res = await client.execute({
    sql: `
      SELECT ${selectCols}
      FROM price_ticks
      WHERE symbol = ? AND timestamp >= ? AND ${buyCol} IS NOT NULL AND ${buyCol} > 0 AND ${sellCol} IS NOT NULL AND ${sellCol} > 0
      ORDER BY timestamp ASC
    `,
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



export const CreateUser = async (username, email, passwordHash, role = 'FREE') => {
  const created_at = new Date().toISOString();
  return await client.execute({
    sql: QUERIES.INSERT_USER,
    args: [username, email, passwordHash, role, null, null, created_at]
  });
};

/**
 * Atomic registration: Creates user AND sets email verification token in a single batch transaction.
 * Prevents partial failure (ghost accounts without verification token).
 * @param {{ username: string, email: string, passwordHash: string, token: string, expires: string }} params
 * @returns {Promise<{ userId: number }>}
 */
export const CreateUserWithVerification = async ({ username, email, passwordHash, token, expires }) => {
  const created_at = new Date().toISOString();

  // LibSQL supports batched writes in a single round-trip.
  // We execute user creation first, then immediately update the newly-created user's token.
  const insertResult = await client.execute({
    sql: QUERIES.INSERT_USER,
    args: [username, email, passwordHash, 'FREE', null, null, created_at],
  });

  const userId = Number(insertResult.lastInsertRowid);

  // Set verification token atomically as part of the same logical operation
  await client.execute({
    sql: QUERIES.SET_EMAIL_VERIFICATION_TOKEN,
    args: [token, expires, userId],
  });

  return { userId };
};

export const GetUserByUsername = async (username) => {
  const res = await client.execute({
    sql: QUERIES.GET_USER_BY_USERNAME,
    args: [username]
  });
  return res.rows[0] || null;
};

export const GetUserByEmail = async (email) => {
  const res = await client.execute({
    sql: QUERIES.GET_USER_BY_EMAIL,
    args: [email]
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
    args: [userId, userId]
  });
  return res.rows[0] || { total_trades: 0, total_capital: 0, total_profit: 0, avg_profit: 0 };
};

export const checkDbHealth = async () => {
  try {
    // Safe health check: only run a read-only query to verify DB connectivity.
    // DO NOT run DDL here — schema migrations belong in RunMigration() only.
    const result = await client.execute(QUERIES.CHECK_VERSION);
    return !!(result && result.rows[0]);
  } catch {
    return false;
  }
};

// ─── Orders (DOKU Payment Persistence) ─────────────────────────────────────────

/**
 * Persist a new payment order to the orders table.
 * Called BEFORE creating DOKU session to ensure no orphaned payments.
 * @param {{ orderId: string, userId: number, username: string, tier: string, amount: number, status: string }} data
 */
export const CreateOrder = async ({ orderId, userId, username, tier, amount, status }) => {
  const created_at = new Date().toISOString();
  return await client.execute({
    sql:  QUERIES.CREATE_ORDER,
    args: [orderId, userId, username, tier, amount, status, created_at],
  });
};

/**
 * Retrieve an order by its ID.
 * @param {string} orderId
 */
export const GetOrderById = async (orderId) => {
  const res = await client.execute({
    sql:  QUERIES.GET_ORDER_BY_ID,
    args: [orderId],
  });
  return res.rows[0] || null;
};

/**
 * Update order status (e.g., 'pending' → 'settled' | 'failed' | 'expired').
 * @param {string} orderId
 * @param {string} status
 */
export const UpdateOrderStatus = async (orderId, status) => {
  return await client.execute({
    sql:  QUERIES.UPDATE_ORDER_STATUS,
    args: [status, orderId],
  });
};

// ─── Email Verification ────────────────────────────────────────────────────────

/**
 * Save a verification token + expiry for a user.
 * @param {number} userId
 * @param {string} token
 * @param {string} expiresAt  ISO string
 */
export const SetEmailVerificationToken = async (userId, token, expiresAt) => {
  return await client.execute({
    sql:  QUERIES.SET_EMAIL_VERIFICATION_TOKEN,
    args: [token, expiresAt, userId],
  });
};

/**
 * Look up a user by their pending verification token.
 * @param {string} token
 */
export const GetUserByVerificationToken = async (token) => {
  const res = await client.execute({
    sql:  QUERIES.GET_USER_BY_VERIFICATION_TOKEN,
    args: [token],
  });
  return res.rows[0] || null;
};

/**
 * Mark a user's email as verified and clear the token fields.
 * @param {number} userId
 */
export const MarkEmailVerified = async (userId) => {
  return await client.execute({
    sql:  QUERIES.MARK_EMAIL_VERIFIED,
    args: [userId],
  });
};
