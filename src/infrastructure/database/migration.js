import * as QUERIES from './queries.js';
import { Logger } from '../logger/index.js';

const log = Logger.with('MigrationRunner');

export const RunMigration = async (client) => {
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
        hyperliquid_following INTEGER NOT NULL DEFAULT 0,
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
      const msg = err.message ?? '';
      if (!msg.toLowerCase().includes('duplicate column')) {
        log.warn(`Migration skipped (already applied or error): ${msg}`);
      }
    }
  }

  for (const sql of QUERIES.MIGRATE_RESET_PASSWORD_COLS) {
    try {
      await client.execute(sql);
      log.info(`Migration applied: ${sql.trim().substring(0, 60)}...`);
    } catch (err) {
      const msg = err.message ?? '';
      if (!msg.toLowerCase().includes('duplicate column')) {
        log.warn(`Migration skipped (already applied or error): ${msg}`);
      }
    }
  }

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

  try {
    await client.execute(`
      CREATE TABLE IF NOT EXISTS payment_orders (
        id                  TEXT    PRIMARY KEY,
        user_id             INTEGER NOT NULL,
        username            TEXT,
        tier                TEXT    NOT NULL,
        amount              REAL    NOT NULL,
        provider            TEXT    NOT NULL,
        status              TEXT    NOT NULL DEFAULT 'pending',
        snap_token          TEXT,
        redirect_url        TEXT,
        created_at          TEXT    DEFAULT (datetime('now', 'localtime')),
        settled_at          TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);
    await client.execute(`CREATE INDEX IF NOT EXISTS idx_payment_orders_user_id ON payment_orders(user_id)`);
    log.info('Migration: payment_orders table verified/created.');
  } catch (err) {
    log.warn(`Migration payment_orders failed: ${err.message}`);
  }
};
