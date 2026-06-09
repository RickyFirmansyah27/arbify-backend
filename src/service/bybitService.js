import WebSocket from 'ws';
import { Logger } from '../infrastructure/logger/index.js';
import { broadcast } from '../utils/websocket.js';
import { config } from '../infrastructure/config/globalConfig.js';
import _ from 'lodash';

const log = Logger.with('BybitWS');

const COINS = [
  'btc', 'eth', 'sol', 'xrp', 'ada', 'doge', 'shib', 'avax', 'dot', 'link',
  'trx', 'ltc', 'near', 'bch', 'uni', 'apt', 'fil', 'atom', 'vet',
  'ldo', 'arb', 'op', 'grt', 'algo', 'imx', 'stx', 'rndr', 'inj', 'theta',
  'egld', 'flow', 'axs', 'sand', 'mana', 'chz', 'ape', 'aave', 'crv', 'mkr',
  'snx', 'rune', 'wld', 'sui', 'tia', 'sei', 'jasmy', 'gala', 'ftm', 'eos'
];
// Note: 'matic' removed — Bybit listed it as MATICUSDT (now POL) but symbol still active,
// keeping only clear spot perpetual pairs to avoid stale data.

let ws = null;
let isReconnecting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;

/** Heartbeat ping interval — Bybit requires ping every <30s or it closes the connection */
let pingInterval = null;

const PING_INTERVAL_MS = 20000; // 20 seconds — Bybit closes idle connections after 30s

const startHeartbeat = () => {
  stopHeartbeat();
  pingInterval = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ op: 'ping' }));
    }
  }, PING_INTERVAL_MS);
  log.info('Bybit heartbeat started (ping every 20s).');
};

const stopHeartbeat = () => {
  if (pingInterval) {
    clearInterval(pingInterval);
    pingInterval = null;
  }
};

export const InitBybitWebSocket = () => {
  if (ws) {
    log.warn('Bybit WebSocket connection already exists, skipping initialization');
    return;
  }

  log.info('Connecting to Bybit WebSocket Ticker Streams (49 coins)...');

  try {
    ws = new WebSocket(config.ws.bybitUrl);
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

    // Start heartbeat to keep connection alive
    startHeartbeat();

    // Subscribe to tickers for all coins in chunks of 10 to avoid exceeding subscription limits
    const chunks = _.chunk(COINS, 10);
    _.forEach(chunks, (chunk, index) => {
      const subArgs = _.map(chunk, (c) => `tickers.${c.toUpperCase()}USDT`);
      const subMessage = {
        op: 'subscribe',
        req_id: `sub-49coins-${index}`,
        args: subArgs
      };
      ws.send(JSON.stringify(subMessage));
    });
    log.info(`Sent subscription messages in ${chunks.length} chunks of 10 to Bybit stream.`);
  });

  ws.on('message', (message) => {
    try {
      const payload = JSON.parse(message.toString());

      // Handle pong response from heartbeat — just log at debug level
      if (payload.op === 'pong' || payload.ret_msg === 'pong') {
        log.debug('Bybit pong received — connection alive.');
        return;
      }

      if (payload.op === 'subscribe') {
        log.info(`Bybit subscription response (req_id: ${payload.req_id || 'N/A'}): ${payload.success ? 'Success' : 'Failed'}`);
        if (!payload.success) {
          log.warn(`Subscription failed payload details: ${JSON.stringify(payload)}`);
        }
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
    } catch (error) {
      log.error(`Error processing Bybit WebSocket message: ${error.message}`);
    }
  });

  ws.on('error', (error) => {
    log.error(`Bybit WebSocket error encountered: ${error.message}`);
  });

  ws.on('close', (code, reason) => {
    log.warn(`Bybit WebSocket connection closed (Code: ${code}, Reason: ${reason || 'No reason provided'}).`);
    stopHeartbeat();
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

  // Use a capped exponential backoff with jitter — max 60 seconds
  // After the first few failures, stop increasing (cap at 60s) to avoid very long waits
  const baseDelay = Math.min(5000 * Math.pow(1.5, reconnectAttempts - 1), 60000);
  const delay = baseDelay + Math.floor(Math.random() * 2000);
  const delaySec = (delay / 1000).toFixed(1);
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
  stopHeartbeat();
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
