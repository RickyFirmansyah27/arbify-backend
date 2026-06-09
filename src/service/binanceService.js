import WebSocket from 'ws';
import { Logger } from '../infrastructure/logger/index.js';
import { InsertRealtimeTick } from './dbService.js';
import { subscribe, unsubscribe, broadcast } from '../utils/websocket.js';
import { config } from '../infrastructure/config/globalConfig.js';
import _ from 'lodash';

const log = Logger.with('BinanceWS');

const COINS = [
  'btc', 'eth', 'bnb', 'sol', 'xrp', 'ada', 'doge', 'shib', 'avax', 'dot', 'link',
  'trx', 'matic', 'ltc', 'near', 'bch', 'uni', 'apt', 'fil', 'atom', 'vet',
  'ldo', 'arb', 'op', 'grt', 'algo', 'imx', 'stx', 'rndr', 'inj', 'theta',
  'egld', 'flow', 'axs', 'sand', 'mana', 'chz', 'ape', 'aave', 'crv', 'mkr',
  'snx', 'rune', 'wld', 'sui', 'tia', 'sei', 'jasmy', 'gala', 'ftm'
];

let ws = null;
let isReconnecting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;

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
  const payload = { symbol: symbol.toLowerCase(), exchange: 'binance', price, timestamp };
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

  // Dynamically build the combined stream url for all 50 coins
  const streams = _.map(COINS, (c) => `${c}usdt@ticker`).join('/');
  const binanceWsUrl = `${config.ws.binanceUrl}?streams=${streams}`;

  log.info(`Connecting to Binance WebSocket Combined Streams (50 coins)...`);

  try {
    ws = new WebSocket(binanceWsUrl);
  } catch (error) {
    log.error(`Failed to construct WebSocket: ${error.message}`);
    ScheduleReconnect();
    return;
  }

  ws.on('open', () => {
    log.info('Connected to Binance WebSocket successfully.');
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
      InsertRealtimeTick(symbol, binancePrice, eventTime);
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

const ScheduleReconnect = () => {
  if (isReconnecting) {
    return;
  }
  isReconnecting = true;
  reconnectAttempts++;

  // Add random jitter of 0-2000ms to reconnect delay to avoid synchronization issues
  const delay = Math.min(5000 * Math.pow(2, reconnectAttempts - 1) + Math.floor(Math.random() * 2000), 60000);
  const delaySec = (delay / 1000).toFixed(1);
  log.info(`Auto-reconnect triggered. Retrying in ${delaySec}s (attempt #${reconnectAttempts})...`);

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
  }

  reconnectTimer = setTimeout(() => {
    isReconnecting = false;
    reconnectTimer = null;
    InitBinanceWebSocket();
  }, delay);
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
