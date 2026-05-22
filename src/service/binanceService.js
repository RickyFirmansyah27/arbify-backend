import WebSocket from 'ws';
import { Logger } from '../helper/logger.js';
import { InsertTick } from './dbService.js';
import { subscribe, unsubscribe, broadcast } from '../utils/websocket.js';

const log = Logger.with('BinanceWS');
const BINANCE_WS_URL = 'wss://stream.binance.com:9443/stream?streams=btcusdt@ticker/ethusdt@ticker/solusdt@ticker';

let ws = null;
let isReconnecting = false;
let reconnectTimer = null;

// ─── SSE Subscriptions ───────────────────────────────────────────────────────

export const SubscribeToTicks = (symbol, callback) => {
  const currentCount = subscribe(symbol, callback);
  log.debug(`SSE subscriber added for ${symbol.toLowerCase()} (total: ${currentCount})`);
};

export const UnsubscribeFromTicks = (symbol, callback) => {
  const currentCount = unsubscribe(symbol, callback);
  log.debug(`SSE subscriber removed for ${symbol.toLowerCase()} (total: ${currentCount})`);
};

const BroadcastTick = (symbol, price, timestamp) => {
  const payload = { symbol: symbol.toLowerCase(), price, timestamp };
  broadcast(symbol, payload, (error, key) => {
    if (!error) {
      return;
    }
    log.error(`Error in SSE broadcast callback for ${key}: ${error.message}`);
  });
};

// ─── WebSocket Connection ─────────────────────────────────────────────────────

export const InitBinanceWebSocket = () => {
  if (ws) {
    log.warn('WebSocket connection already exists, skipping initialization');
    return;
  }

  log.info('Connecting to Binance WebSocket Combined Streams...');

  try {
    ws = new WebSocket(BINANCE_WS_URL);
  } catch (error) {
    log.error(`Failed to construct WebSocket: ${error.message}`);
    ScheduleReconnect();
    return;
  }

  ws.on('open', () => {
    log.info('Connected to Binance WebSocket successfully.');
    isReconnecting = false;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  });

  ws.on('message', (message) => {
    try {
      const payload = JSON.parse(message.toString());

      if (!payload.stream) {
        return;
      }
      if (!payload.data) {
        return;
      }

      const rawSymbol = payload.data.s;
      const rawPrice = payload.data.c;
      const eventTime = payload.data.E;

      if (!rawSymbol) {
        return;
      }
      if (!rawPrice) {
        return;
      }

      const symbol = rawSymbol.toLowerCase();
      const binancePrice = parseFloat(rawPrice);

      if (isNaN(binancePrice)) {
        log.warn(`Invalid price received from WebSocket for ${symbol}: ${rawPrice}`);
        return;
      }

      BroadcastTick(symbol, binancePrice, eventTime);
      InsertTick(symbol, binancePrice, eventTime);

      log.debug(`Logged tick: ${symbol.toUpperCase()} = $${binancePrice}`);
    } catch (error) {
      log.error(`Error processing WebSocket message: ${error.message}`);
    }
  });

  ws.on('error', (error) => {
    log.error(`WebSocket error encountered: ${error.message}`);
  });

  ws.on('close', (code, reason) => {
    log.warn(`WebSocket connection closed (Code: ${code}, Reason: ${reason || 'No reason provided'}).`);
    ws = null;
    ScheduleReconnect();
  });
};

// ─── Connection Lifecycle & Cleanup ───────────────────────────────────────────

const ScheduleReconnect = () => {
  if (isReconnecting) {
    return;
  }
  isReconnecting = true;
  log.info('Auto-reconnect triggered. Retrying connection in 5 seconds...');

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
  }

  reconnectTimer = setTimeout(() => {
    isReconnecting = false;
    reconnectTimer = null;
    InitBinanceWebSocket();
  }, 5000);
};

export const CloseBinanceWebSocket = () => {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  isReconnecting = false;
  if (ws) {
    ws.terminate();
    ws = null;
    log.info('WebSocket connection closed manually.');
  }
};
