export const DROP_AND_CREATE_TABLES = `
  DROP TABLE IF EXISTS price_ticks;
  CREATE TABLE price_ticks (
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

  DROP TABLE IF EXISTS realtime_ticks;
  CREATE TABLE realtime_ticks (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp           INTEGER NOT NULL,
    symbol              TEXT    NOT NULL,
    price               REAL    NOT NULL,
    received_at         TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_realtime_ticks_symbol_timestamp
    ON realtime_ticks(symbol, timestamp);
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

export const CHECK_VERSION = 'SELECT sqlite_version() AS version';
