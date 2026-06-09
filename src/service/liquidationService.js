import WebSocket from 'ws';
import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('LiquidationService');

// In-memory cache for liquidations (stores max 30 items)
const liquidationCache = [];
let ws = null;
let isReconnecting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;

export const GetLatestLiquidations = () => liquidationCache;

export const InitLiquidationWebSocket = () => {
  if (ws) {
    log.warn('Liquidation WebSocket already initialized, skipping.');
    return;
  }

  const url = 'wss://fstream.binance.com/ws/!forceOrder@arr';
  log.info('Connecting to Binance Futures Liquidation stream...');

  try {
    ws = new WebSocket(url);
  } catch (error) {
    log.error(`Failed to construct Liquidation WebSocket: ${error.message}`);
    ScheduleReconnect();
    return;
  }

  ws.on('open', () => {
    log.info('Connected to Binance Futures Liquidation stream successfully.');
    isReconnecting = false;
    reconnectAttempts = 0;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  });

  ws.on('message', (message) => {
    try {
      const payload = JSON.parse(message.toString());
      if (payload && payload.e === 'forceOrder' && payload.o) {
        const o = payload.o;
        const symbol = o.s.toUpperCase();
        const side = o.S; // 'SELL' (Long liquidation) or 'BUY' (Short liquidation)
        const quantity = parseFloat(o.q);
        const avgPrice = parseFloat(o.ap);
        const amountUsd = quantity * avgPrice;
        const timestamp = o.T;

        // Filter: only keep large liquidations (> $5,000 USD) to avoid noise
        if (amountUsd >= 5000) {
          const liquidation = {
            id: 'liq_' + timestamp + '_' + Math.random().toString(36).substring(2, 5),
            symbol,
            coin: symbol.replace('USDT', ''),
            side: side === 'SELL' ? 'LONG' : 'SHORT',
            quantity,
            price: avgPrice,
            amountUsd: Math.round(amountUsd),
            timestamp
          };

          liquidationCache.unshift(liquidation);

          // Limit cache to 30 items
          if (liquidationCache.length > 30) {
            liquidationCache.pop();
          }
        }
      }
    } catch (err) {
      log.debug(`Error parsing liquidation message: ${err.message}`);
    }
  });

  ws.on('error', (error) => {
    log.error(`Liquidation WebSocket error: ${error.message}`);
  });

  ws.on('close', (code, reason) => {
    log.warn(`Liquidation WebSocket closed (Code: ${code}, Reason: ${reason || 'No reason'}).`);
    ws = null;
    ScheduleReconnect();
  });
};

const ScheduleReconnect = () => {
  if (isReconnecting) return;
  isReconnecting = true;
  reconnectAttempts++;

  const delay = Math.min(5000 * Math.pow(2, reconnectAttempts - 1) + Math.floor(Math.random() * 2000), 60000);
  log.info(`Liquidation WS Reconnecting in ${(delay / 1000).toFixed(1)}s...`);

  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    isReconnecting = false;
    reconnectTimer = null;
    InitLiquidationWebSocket();
  }, delay);
};

export const CloseLiquidationWebSocket = () => {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  isReconnecting = false;
  if (ws) {
    ws.terminate();
    ws = null;
    log.info('Liquidation WebSocket closed manually.');
  }
};
