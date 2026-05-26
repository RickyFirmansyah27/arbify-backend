export const DROP_AND_CREATE_TABLES = `
  CREATE TABLE IF NOT EXISTS price_ticks (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp           TEXT    NOT NULL,
    symbol              TEXT    NOT NULL,
    binance_price       REAL,
    coincap_price       REAL,
    coingecko_price     REAL,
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

  CREATE TABLE IF NOT EXISTS realtime_ticks (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp           INTEGER NOT NULL,
    symbol              TEXT    NOT NULL,
    price               REAL    NOT NULL,
    received_at         TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_realtime_ticks_symbol_timestamp
    ON realtime_ticks(symbol, timestamp);

  CREATE TABLE IF NOT EXISTS historical_klines (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol              TEXT    NOT NULL,
    open_time           INTEGER NOT NULL,
    open_price          REAL    NOT NULL,
    high_price          REAL    NOT NULL,
    low_price           REAL    NOT NULL,
    close_price         REAL    NOT NULL,
    volume              REAL    NOT NULL,
    close_time          INTEGER NOT NULL,
    UNIQUE(symbol, open_time)
  );
  CREATE INDEX IF NOT EXISTS idx_historical_klines_symbol_time
    ON historical_klines(symbol, open_time);

  CREATE INDEX IF NOT EXISTS idx_price_ticks_timestamp
    ON price_ticks(timestamp);

  CREATE INDEX IF NOT EXISTS idx_historical_klines_open_time
    ON historical_klines(open_time);

  CREATE TABLE IF NOT EXISTS rules (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    name                TEXT    NOT NULL,
    symbol              TEXT    NOT NULL,
    rule_type           TEXT    NOT NULL,
    threshold           REAL    NOT NULL,
    time_window_hours   INTEGER NOT NULL,
    is_active           INTEGER NOT NULL DEFAULT 1,
    created_at          TEXT    NOT NULL
  );
`;

export const INSERT_TICK = `
  INSERT OR REPLACE INTO price_ticks (
    timestamp, symbol, binance_price, coincap_price, coingecko_price,
    best_buy_price, best_buy_provider, best_sell_price, best_sell_provider,
    spread, spread_percentage, received_at
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

export const INSERT_REALTIME_TICK = `
  INSERT INTO realtime_ticks (timestamp, symbol, price, received_at)
  VALUES (?, ?, ?, ?)
`;

export const GET_REALTIME_HISTORY = `
  SELECT * FROM realtime_ticks
  WHERE symbol = ? AND timestamp >= ?
  ORDER BY timestamp ASC
`;

export const GET_LATEST_REALTIME_TICK = `
  SELECT * FROM realtime_ticks
  WHERE symbol = ?
  ORDER BY timestamp DESC
  LIMIT 1
`;

export const GET_PRICE_STATS = `
  SELECT
    MIN(price) AS minPrice,
    MAX(price) AS maxPrice,
    AVG(price) AS avgPrice,
    COUNT(*)   AS totalTicks
  FROM realtime_ticks
  WHERE symbol = ? AND timestamp >= ?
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

export const DELETE_OLD_REALTIME_TICKS = `
  DELETE FROM realtime_ticks
  WHERE timestamp < ?
`;

export const DELETE_OLD_HISTORICAL_KLINES = `
  DELETE FROM historical_klines
  WHERE open_time < ?
`;

export const CHECK_VERSION = 'SELECT sqlite_version() AS version';

export const INSERT_HISTORICAL_KLINE = `
  INSERT OR REPLACE INTO historical_klines (
    symbol, open_time, open_price, high_price, low_price, close_price, volume, close_time
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`;

export const GET_HISTORICAL_KLINES = `
  SELECT * FROM historical_klines
  WHERE symbol = ? AND open_time >= ? AND open_time <= ?
  ORDER BY open_time ASC
`;

export const COUNT_HISTORICAL_KLINES = `
  SELECT COUNT(*) AS count FROM historical_klines WHERE symbol = ?
`;

export const INSERT_RULE = `
  INSERT INTO rules (name, symbol, rule_type, threshold, time_window_hours, is_active, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`;

export const GET_ALL_RULES = `
  SELECT * FROM rules ORDER BY id DESC
`;

export const GET_RULE_BY_ID = `
  SELECT * FROM rules WHERE id = ?
`;

export const UPDATE_RULE = `
  UPDATE rules
  SET name = ?, symbol = ?, rule_type = ?, threshold = ?, time_window_hours = ?, is_active = ?
  WHERE id = ?
`;

export const DELETE_RULE = `
  DELETE FROM rules WHERE id = ?
`;
