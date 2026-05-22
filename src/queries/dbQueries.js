export const DROP_AND_CREATE_TABLES = `
  DROP TABLE IF EXISTS price_ticks;
  CREATE TABLE price_ticks (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol        TEXT    NOT NULL,
    binance_price REAL    NOT NULL,
    event_time    TEXT    NOT NULL,
    received_at   TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_price_ticks_symbol_received
    ON price_ticks(symbol, received_at);
`;

export const INSERT_TICK = `
  INSERT INTO price_ticks (symbol, binance_price, event_time, received_at)
  VALUES (?, ?, ?, ?)
`;

export const GET_HISTORY_BY_SYMBOL = `
  SELECT id, symbol, binance_price, event_time, received_at
  FROM price_ticks
  WHERE symbol = ? AND received_at >= ?
  ORDER BY received_at ASC, id ASC
`;

export const GET_HISTORY_ALL = `
  SELECT id, symbol, binance_price, event_time, received_at
  FROM price_ticks
  WHERE received_at >= ?
  ORDER BY received_at ASC, id ASC
`;

export const GET_PRICE_STATS = `
  SELECT
    MIN(binance_price)  AS minPrice,
    MAX(binance_price)  AS maxPrice,
    AVG(binance_price)  AS avgPrice,
    COUNT(*)            AS totalTicks
  FROM price_ticks
  WHERE symbol = ? AND received_at >= ?
`;

export const GET_LEDGER_BY_SYMBOL = `
  SELECT id, symbol, binance_price, event_time, received_at
  FROM price_ticks
  WHERE symbol = ? AND received_at >= ?
  ORDER BY id DESC
  LIMIT ? OFFSET ?
`;

export const GET_LEDGER_ALL = `
  SELECT id, symbol, binance_price, event_time, received_at
  FROM price_ticks
  WHERE received_at >= ?
  ORDER BY id DESC
  LIMIT ? OFFSET ?
`;

export const GET_LEDGER_COUNT_BY_SYMBOL = `
  SELECT COUNT(*) AS total FROM price_ticks
  WHERE symbol = ? AND received_at >= ?
`;

export const GET_LEDGER_COUNT_ALL = `
  SELECT COUNT(*) AS total FROM price_ticks
  WHERE received_at >= ?
`;

export const DELETE_OLD_TICKS = `
  DELETE FROM price_ticks
  WHERE received_at < ?
`;

export const TEST_CONNECTION = 'SELECT 1';
