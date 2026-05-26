import WebSocket from 'ws';
import { Logger } from '../helper/logger.js';
import { broadcast } from '../utils/websocket.js';
import { config } from '../config/globalConfig.js';
import _ from 'lodash';

const log = Logger.with('BybitWS');

const COINS = [
  'btc', 'eth', 'sol', 'xrp', 'ada', 'doge', 'shib', 'avax', 'dot', 'link',
  'trx', 'matic', 'ltc', 'near', 'bch', 'uni', 'apt', 'fil', 'atom', 'vet',
  'ldo', 'arb', 'op', 'grt', 'algo', 'imx', 'stx', 'rndr', 'inj', 'theta',
  'egld', 'flow', 'axs', 'sand', 'mana', 'chz', 'ape', 'aave', 'crv', 'mkr',
  'snx', 'rune', 'wld', 'sui', 'tia', 'sei', 'jasmy', 'gala', 'ftm', 'eos'
];

let ws = null;
let isReconnecting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;

export const InitBybitWebSocket = () => {
  if (ws) {
    log.warn('Bybit WebSocket connection already exists, skipping initialization');
    return;
  }

  log.info('Connecting to Bybit WebSocket Ticker Streams (50 coins)...');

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

    // Subscribe to tickers for all 50 coins in chunks of 10 to avoid exceeding subscription limits
    const chunks = _.chunk(COINS, 10);
    _.forEach(chunks, (chunk, index) => {
      const subArgs = _.map(chunk, (c) => `tickers.${c.toUpperCase()}USDT`);
      const subMessage = {
        op: 'subscribe',
        req_id: `sub-50coins-${index}`,
        args: subArgs
      };
      ws.send(JSON.stringify(subMessage));
    });
    log.info(`Sent subscription messages in ${chunks.length} chunks of 10 to Bybit stream.`);
  });

  ws.on('message', (message) => {
    try {
      const payload = JSON.parse(message.toString());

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
