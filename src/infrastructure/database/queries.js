export const DROP_AND_CREATE_TABLES = `
  CREATE TABLE IF NOT EXISTS price_ticks (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp           TEXT    NOT NULL,
    symbol              TEXT    NOT NULL,
    binance_price       REAL,
    bybit_price         REAL,
    gateio_price        REAL,
    tokocrypto_price    REAL,
    indodax_price       REAL,
    reku_price          REAL,
    pintu_price         REAL,
    best_buy_price      REAL    NOT NULL,
    best_buy_provider   TEXT    NOT NULL,
    best_sell_price     REAL    NOT NULL,
    best_sell_provider  TEXT    NOT NULL,
    spread              REAL    NOT NULL,
    spread_percentage   REAL    NOT NULL,
    received_at         TEXT    NOT NULL,
    UNIQUE(symbol, timestamp)
  );
  CREATE INDEX IF NOT EXISTS idx_price_ticks_symbol_timestamp
    ON price_ticks(symbol, timestamp);

  CREATE INDEX IF NOT EXISTS idx_price_ticks_timestamp
    ON price_ticks(timestamp);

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
  );

  CREATE TABLE IF NOT EXISTS affiliate_clicks (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id             INTEGER,
    exchange            TEXT    NOT NULL,
    coin                TEXT    NOT NULL,
    clicked_at          TEXT    NOT NULL
  );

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
  );
  CREATE INDEX IF NOT EXISTS idx_trade_journal_user_id
    ON trade_journal(user_id);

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
  );

  CREATE INDEX IF NOT EXISTS idx_payment_orders_user_id
    ON payment_orders(user_id);
`;

// Safe migration: add local exchange columns and user columns to existing databases.
// SQLite does not support IF NOT EXISTS on ALTER TABLE, so we run each
// separately and ignore the "duplicate column" error in the migration runner.
export const MIGRATE_ADD_LOCAL_PRICES = [
  `ALTER TABLE price_ticks ADD COLUMN tokocrypto_price REAL`,
  `ALTER TABLE price_ticks ADD COLUMN indodax_price REAL`,
  `ALTER TABLE price_ticks ADD COLUMN reku_price REAL`,
  `ALTER TABLE price_ticks ADD COLUMN pintu_price REAL`,
  `ALTER TABLE users ADD COLUMN onboarding_completed INTEGER DEFAULT 0`,
  `ALTER TABLE users ADD COLUMN email TEXT`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email)`,
  // Email verification columns (migration M2)
  `ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE users ADD COLUMN email_verification_token TEXT`,
  `ALTER TABLE users ADD COLUMN email_verification_expires TEXT`,
  `ALTER TABLE users ADD COLUMN hyperliquid_following INTEGER NOT NULL DEFAULT 0`,
];

export const MIGRATE_RESET_PASSWORD_COLS = [
  `ALTER TABLE users ADD COLUMN password_reset_token TEXT`,
  `ALTER TABLE users ADD COLUMN password_reset_expires TEXT`,
];

export const INSERT_TICK = `
  INSERT OR REPLACE INTO price_ticks (
    timestamp, symbol, binance_price, bybit_price, gateio_price,
    tokocrypto_price, indodax_price, reku_price, pintu_price,
    best_buy_price, best_buy_provider, best_sell_price, best_sell_provider,
    spread, spread_percentage, received_at
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

export const GET_LEDGER_BY_SYMBOL = `
  SELECT * FROM price_ticks
  WHERE symbol = ? AND timestamp >= ?
  ORDER BY timestamp DESC
  LIMIT ? OFFSET ?
`;

export const GET_LEDGER_ALL = `
  SELECT * FROM price_ticks
  WHERE timestamp >= ?
  ORDER BY timestamp DESC
  LIMIT ? OFFSET ?
`;

export const GET_LEDGER_COUNT_BY_SYMBOL = `
  SELECT COUNT(*) AS total FROM price_ticks
  WHERE symbol = ? AND timestamp >= ?
`;

export const GET_LEDGER_COUNT_ALL = `
  SELECT COUNT(*) AS total FROM price_ticks
  WHERE timestamp >= ?
`;

export const DELETE_OLD_TICKS = `
  DELETE FROM price_ticks
  WHERE timestamp < ?
`;


export const CHECK_VERSION = 'SELECT sqlite_version() AS version';

export const GET_TICKS_FOR_HEATMAP = `
  SELECT timestamp, binance_price, bybit_price, gateio_price, tokocrypto_price, indodax_price, reku_price, pintu_price
  FROM price_ticks
  WHERE symbol = ? AND timestamp >= ?
  ORDER BY timestamp ASC
`;

export const INSERT_USER = `
  INSERT INTO users (username, email, password_hash, role, telegram_chat_id, api_key, hyperliquid_following, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`;

export const GET_USER_BY_USERNAME = `
  SELECT * FROM users WHERE username = ?
`;

export const GET_USER_BY_EMAIL = `
  SELECT * FROM users WHERE email = ?
`;

export const GET_USER_BY_ID = `
  SELECT * FROM users WHERE id = ?
`;

export const GET_USER_BY_API_KEY = `
  SELECT * FROM users WHERE api_key = ?
`;

export const UPDATE_USER_ROLE = `
  UPDATE users SET role = ? WHERE id = ?
`;

export const UPDATE_USER_TELEGRAM_CHAT_ID = `
  UPDATE users SET telegram_chat_id = ? WHERE id = ?
`;

export const UPDATE_USER_API_KEY = `
  UPDATE users SET api_key = ? WHERE id = ?
`;

export const INSERT_AFFILIATE_CLICK = `
  INSERT INTO affiliate_clicks (user_id, exchange, coin, clicked_at)
  VALUES (?, ?, ?, ?)
`;

export const UPDATE_USER_ONBOARDING_COMPLETED = `
  UPDATE users SET onboarding_completed = ? WHERE id = ?
`;

export const UPDATE_USER_HYPERLIQUID_FOLLOWING = `
  UPDATE users SET hyperliquid_following = ? WHERE id = ?
`;

export const INSERT_WATCHLIST = `
  INSERT OR REPLACE INTO user_watchlist (user_id, coin, threshold_score, created_at)
  VALUES (?, ?, ?, ?)
`;

export const GET_WATCHLIST_BY_USER = `
  SELECT * FROM user_watchlist WHERE user_id = ? ORDER BY id DESC
`;

export const DELETE_WATCHLIST_ITEM = `
  DELETE FROM user_watchlist WHERE user_id = ? AND coin = ?
`;

export const UPDATE_WATCHLIST_THRESHOLD = `
  UPDATE user_watchlist SET threshold_score = ? WHERE user_id = ? AND coin = ?
`;

export const GET_LEADERBOARD_ROUTES = `
  SELECT best_buy_provider, best_sell_provider, COUNT(*) as frequency, AVG(spread_percentage) as avg_spread
  FROM price_ticks
  WHERE timestamp >= ? AND spread_percentage > 0.1
  GROUP BY best_buy_provider, best_sell_provider
  ORDER BY frequency DESC
  LIMIT 5
`;

export const GET_LEADERBOARD_COINS = `
  SELECT symbol, COUNT(*) as frequency
  FROM price_ticks
  WHERE timestamp >= ? AND spread_percentage > 0.1
  GROUP BY symbol
  ORDER BY frequency DESC
  LIMIT 3
`;

export const GET_BEST_TIME_ANALYTICS = `
  SELECT 
    CAST(strftime('%H', timestamp) AS INTEGER) AS hour,
    CAST(strftime('%w', timestamp) AS INTEGER) AS day_of_week,
    AVG(spread_percentage) AS avg_spread,
    COUNT(*) AS count
  FROM price_ticks
  WHERE symbol = ? AND timestamp >= ?
  GROUP BY hour, day_of_week
  ORDER BY day_of_week ASC, hour ASC
`;

export const INSERT_TRADE_JOURNAL = `
  INSERT INTO trade_journal (user_id, coin, buy_exchange, sell_exchange, capital_idr, actual_profit_idr, executed_at, notes)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`;

export const GET_TRADE_JOURNAL_BY_USER = `
  SELECT * FROM trade_journal WHERE user_id = ? ORDER BY executed_at DESC
`;

export const DELETE_TRADE_JOURNAL = `
  DELETE FROM trade_journal WHERE id = ? AND user_id = ?
`;

export const GET_TRADE_JOURNAL_STATS = `
  SELECT 
    COUNT(*) as total_trades,
    COALESCE((SELECT capital_idr FROM trade_journal WHERE user_id = ? ORDER BY executed_at ASC, id ASC LIMIT 1), 0) as total_capital,
    COALESCE(SUM(actual_profit_idr), 0) as total_profit,
    COALESCE(AVG(actual_profit_idr), 0) as avg_profit
  FROM trade_journal
  WHERE user_id = ?
`;

// ─── Orders (DOKU/Midtrans Payment) ───────────────────────────────────────────

export const CREATE_ORDER = `
  INSERT INTO payment_orders (id, user_id, username, tier, amount, provider, status, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`;

export const GET_ORDER_BY_ID = `
  SELECT * FROM payment_orders WHERE id = ?
`;

export const UPDATE_ORDER_STATUS = `
  UPDATE payment_orders SET status = ? WHERE id = ?
`;

// ─── Email Verification ───────────────────────────────────────────────────────

export const SET_EMAIL_VERIFICATION_TOKEN = `
  UPDATE users
  SET email_verification_token = ?,
      email_verification_expires = ?,
      email_verified = 0
  WHERE id = ?
`;

export const GET_USER_BY_VERIFICATION_TOKEN = `
  SELECT * FROM users WHERE email_verification_token = ?
`;

export const MARK_EMAIL_VERIFIED = `
  UPDATE users
  SET email_verified = 1,
      email_verification_token = NULL,
      email_verification_expires = NULL
  WHERE id = ?
`;

// ─── Password Reset ────────────────────────────────────────────────────────────

export const SET_PASSWORD_RESET_TOKEN = `
  UPDATE users
  SET password_reset_token = ?,
      password_reset_expires = ?
  WHERE email = ?
`;

export const GET_USER_BY_RESET_TOKEN = `
  SELECT * FROM users WHERE password_reset_token = ?
`;

export const CLEAR_PASSWORD_RESET_TOKEN = `
  UPDATE users
  SET password_reset_token = NULL,
      password_reset_expires = NULL
  WHERE id = ?
`;

export const UPDATE_PASSWORD_HASH = `
  UPDATE users SET password_hash = ? WHERE id = ?
`;
