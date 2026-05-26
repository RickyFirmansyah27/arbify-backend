import WebSocket from 'ws';
import { Logger } from '../helper/logger.js';
import { broadcast } from '../utils/websocket.js';

const log = Logger.with('BybitWS');
const BYBIT_WS_URL = 'wss://stream.bybit.com/v5/public/linear';

let ws = null;
let isReconnecting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;

export const InitBybitWebSocket = () => {
  if (ws) {
    log.warn('Bybit WebSocket connection already exists, skipping initialization');
    return;
  }

  log.info('Connecting to Bybit WebSocket Ticker Streams...');

  try {
    ws = new WebSocket(BYBIT_WS_URL);
  } catch (error) {
    log.error(`Failed to construct Bybit WebSocket: ${error.message}`);
    ScheduleReconnect();
    return;
  }

  ws.on('open', () => {
    log.info('Connected to Bybit WebSocket successfully.');
    isReconnecting = false;
    reconnectAttempts = 0;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    // Subscribe to tickers for BTC, ETH, and SOL
    const subMessage = {
      op: 'subscribe',
      args: ['tickers.BTCUSDT', 'tickers.ETHUSDT', 'tickers.SOLUSDT']
    };
    ws.send(JSON.stringify(subMessage));
    log.info('Sent subscription message to Bybit stream.');
  });

  ws.on('message', (message) => {
    try {
      const payload = JSON.parse(message.toString());

      if (payload.op === 'subscribe') {
        log.info(`Bybit subscription response: ${payload.success ? 'Success' : 'Failed'}`);
        return;
      }

      if (!payload.topic || !payload.data) {
        return;
      }

      const symbol = payload.data.symbol?.toLowerCase();
      const rawPrice = payload.data.lastPrice;
      const eventTime = payload.ts;

      if (!symbol || !rawPrice) {
        return;
      }

      const bybitPrice = parseFloat(rawPrice);
      if (isNaN(bybitPrice)) {
        log.warn(`Invalid price received from Bybit WebSocket for ${symbol}: ${rawPrice}`);
        return;
      }

      // Broadcast the Bybit tick to the memory EventSource
      const payloadBroadcast = {
        symbol: symbol.toLowerCase(),
        exchange: 'bybit',
        price: bybitPrice,
        timestamp: Number(eventTime),
      };
      broadcast(symbol.toLowerCase(), payloadBroadcast);
      
      log.debug(`Bybit WS tick: ${symbol.toUpperCase()} = $${bybitPrice} | ${eventTime}`);
    } catch (error) {
      log.error(`Error processing Bybit WebSocket message: ${error.message}`);
    }
  });

  ws.on('error', (error) => {
    log.error(`Bybit WebSocket error encountered: ${error.message}`);
  });

  ws.on('close', (code, reason) => {
    log.warn(`Bybit WebSocket connection closed (Code: ${code}, Reason: ${reason || 'No reason provided'}).`);
    ws = null;
    ScheduleReconnect();
  });
};

const ScheduleReconnect = () => {
  if (isReconnecting) {
    return;
  }
  isReconnecting = true;
  reconnectAttempts++;

  const delay = Math.min(5000 * Math.pow(2, reconnectAttempts - 1), 60000);
  const delaySec = delay / 1000;
  log.info(`Bybit Auto-reconnect triggered. Retrying in ${delaySec}s (attempt #${reconnectAttempts})...`);

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
  }

  reconnectTimer = setTimeout(() => {
    isReconnecting = false;
    reconnectTimer = null;
    InitBybitWebSocket();
  }, delay);
};

export const CloseBybitWebSocket = () => {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  isReconnecting = false;
  if (ws) {
    ws.terminate();
    ws = null;
    log.info('Bybit WebSocket connection closed manually.');
  }
};
