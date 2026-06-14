import WebSocket from 'ws';
import crypto from 'crypto';
import _ from 'lodash';
import { Logger } from '../../infrastructure/logger/index.js';
import { appEventBus } from '../../infrastructure/events/AppEventBus.js';

const log = Logger.with('LiquidationGateway');

const COINS = [
  'btc', 'eth', 'sol', 'xrp', 'ada', 'doge', 'shib', 'avax', 'dot', 'link',
  'trx', 'ltc', 'near', 'bch', 'uni', 'apt', 'fil', 'atom', 'vet',
  'ldo', 'arb', 'op', 'grt', 'algo', 'imx', 'stx', 'rndr', 'inj', 'theta',
  'egld', 'flow', 'axs', 'sand', 'mana', 'chz', 'ape', 'aave', 'crv', 'mkr',
  'snx', 'rune', 'wld', 'sui', 'tia', 'sei', 'jasmy', 'gala', 'ftm', 'eos'
];

const liquidationCache = [];
let ws = null;
let isReconnecting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let pingInterval = null;

const PING_INTERVAL_MS = 20000;

const startHeartbeat = () => {
  stopHeartbeat();
  pingInterval = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ op: 'ping' }));
    }
  }, PING_INTERVAL_MS);
};

const stopHeartbeat = () => {
  if (pingInterval) {
    clearInterval(pingInterval);
    pingInterval = null;
  }
};

export const GetLatestLiquidations = () => {
  return liquidationCache;
};

export const InitLiquidationWebSocket = () => {
  if (ws) {
    log.warn('Liquidation WebSocket already initialized, skipping.');
    return;
  }

  const url = 'wss://stream.bytick.com/v5/public/linear';
  log.info('Connecting to Bybit Futures Liquidation stream...');

  try {
    ws = new WebSocket(url);
  } catch (error) {
    log.error(`Failed to construct Liquidation WebSocket: ${error.message}`);
    ScheduleReconnect();
    return;
  }

  ws.on('open', () => {
    log.info('Connected to Bybit Futures Liquidation stream successfully.');
    isReconnecting = false;
    reconnectAttempts = 0;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    startHeartbeat();

    // Subscribe to liquidations for the coins
    const chunks = _.chunk(COINS, 10);
    _.forEach(chunks, (chunk, index) => {
      const subArgs = _.map(chunk, (c) => {
        const symbol = c.toLowerCase() === 'shib' ? 'SHIB1000' : c.toUpperCase();
        return `allLiquidation.${symbol}USDT`;
      });
      const subMessage = {
        op: 'subscribe',
        req_id: `sub-liq-${index}`,
        args: subArgs
      };
      ws.send(JSON.stringify(subMessage));
    });
    log.info(`Sent Bybit liquidation subscriptions in ${chunks.length} chunks.`);
  });

  ws.on('message', (message) => {
    try {
      const payload = JSON.parse(message.toString());

      if (payload.op === 'pong' || payload.ret_msg === 'pong') {
        return;
      }

      if (payload.op === 'subscribe') {
        log.info(`Bybit liquidation sub response (req_id: ${payload.req_id || 'N/A'}): ${payload.success ? 'Success' : 'Failed'}`);
        return;
      }

      if (payload.topic && payload.topic.startsWith('allLiquidation.') && Array.isArray(payload.data)) {
        const timestamp = payload.ts;
        const isDev = process.env.NODE_ENV === 'development' || !process.env.NODE_ENV;
        const threshold = isDev ? 1 : 1000;

        for (const d of payload.data) {
          const symbol = d.s.toUpperCase();
          const side = d.S; // Buy or Sell
          const price = parseFloat(d.p);
          const quantity = parseFloat(d.v);
          const amountUsd = quantity * price;
          const eventTimestamp = d.T || timestamp;

          if (amountUsd >= threshold) {
            const liquidation = {
              id: `liq_${crypto.randomUUID()}`,
              symbol,
              coin: symbol === 'SHIB1000USDT' ? 'SHIB' : symbol.replace('USDT', ''),
              side: side === 'Buy' ? 'LONG' : 'SHORT', // Di Bybit V5: Buy = long position liquidated (LONG), Sell = short position liquidated (SHORT)
              quantity,
              price,
              amountUsd: Math.round(amountUsd),
              timestamp: eventTimestamp
            };

            log.info(`[LIQUIDATION EVENT DETECTED] Bybit | ${liquidation.coin} | ${liquidation.side} | Amount: $${liquidation.amountUsd}`);

            liquidationCache.unshift(liquidation);

            try {
              appEventBus.emit('new-liquidation', liquidation);
            } catch (emitErr) {
              log.error(`Failed to emit liquidation event: ${emitErr.message}`);
            }
          }
        }

        if (liquidationCache.length > 100) {
          liquidationCache.splice(100);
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

  const delay = Math.min(5000 * Math.pow(2, reconnectAttempts - 1) + Math.floor(Math.random() * 2000), 60000);
  log.info(`Liquidation WS Reconnecting in ${(delay / 1000).toFixed(1)}s...`);

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
  }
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
  stopHeartbeat();
  if (ws) {
    ws.terminate();
    ws = null;
    log.info('Liquidation WebSocket closed manually.');
  }
};
