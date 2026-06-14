import WebSocket from 'ws';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { config } from '../../infrastructure/config/globalConfig.js';
import { Logger } from '../../infrastructure/logger/index.js';
import { appEventBus } from '../../infrastructure/events/AppEventBus.js';

const log = Logger.with('LiquidationGateway');

const liquidationCache = [];
let ws = null;
let isReconnecting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;

export const GetLatestLiquidations = () => {
  return liquidationCache;
};

export const InitLiquidationWebSocket = () => {
  if (ws) {
    log.warn('Liquidation WebSocket already initialized, skipping.');
    return;
  }

  const url = 'wss://fstream.binance.com/ws/!forceOrder@arr';
  log.info('Connecting to Binance Futures Liquidation stream...');

  try {
    const wsOptions = {};
    if (config.proxyUrl) {
      log.info(`Using proxy for Liquidation WS: ${config.proxyUrl}`);
      wsOptions.agent = new HttpsProxyAgent(config.proxyUrl);
    }
    ws = new WebSocket(url, wsOptions);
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
        const side = o.S;
        const quantity = parseFloat(o.q);
        const avgPrice = parseFloat(o.ap);
        const amountUsd = quantity * avgPrice;
        const timestamp = o.T;

        // Capture all events for debugging and allow lower threshold in dev
        const isDev = process.env.NODE_ENV === 'development' || !process.env.NODE_ENV;
        const threshold = isDev ? 1 : 1000;

        if (amountUsd >= threshold) {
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

          log.info(`[LIQUIDATION EVENT DETECTED] ${liquidation.coin} | ${liquidation.side} | Amount: $${liquidation.amountUsd}`);

          liquidationCache.unshift(liquidation);

          // Emit to event bus for real-time streaming
          try {
            appEventBus.emit('new-liquidation', liquidation);
          } catch (emitErr) {
            log.error(`Failed to emit liquidation event: ${emitErr.message}`);
          }

          if (liquidationCache.length > 100) {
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
  if (ws) {
    ws.terminate();
    ws = null;
    log.info('Liquidation WebSocket closed manually.');
  }
};
