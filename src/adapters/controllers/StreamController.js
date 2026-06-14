import { SubscribeToTicks, UnsubscribeFromTicks } from '../../infrastructure/services/binanceService.js';
import { FetchWhaleAlertsLive } from '../gateways/WhaleAlertGateway.js';
import { Logger } from '../../infrastructure/logger/index.js';
import { COIN_KEYS } from '../../infrastructure/config/coinConfig.js';
import { GetCachedScan, GetOpportunitiesForCoin } from '../../core/usecases/scanner/scannerService.js';
import { QueryHistoryTicks } from '../../infrastructure/database/dbService.js';
import { appEventBus } from '../../infrastructure/events/AppEventBus.js';
import { GetLatestLiquidations } from '../gateways/LiquidationGateway.js';

const log = Logger.with('StreamController');
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || '*';

const VALID_SYMBOLS = new Set(COIN_KEYS.map((k) => `${k}usdt`));
const FREE_COINS = new Set(['btc', 'eth', 'bnb']);

export const StreamController = {
  streamTicks: (c) => {
    const symbolParam = c.req.query('symbol') || 'btcusdt';
    const symbol = symbolParam.toLowerCase();

    if (!VALID_SYMBOLS.has(symbol)) {
      return c.json({ success: false, message: `Invalid symbol: ${symbol}` }, 400);
    }

    log.info(`SSE client connected for symbol: ${symbol}`);

    return new Response(
      new ReadableStream({
        async start(controller) {
          const encode = (data) => new TextEncoder().encode(data);
          let cleanedUp = false;
          let tickHandler;
          let heartbeat;

          const ensureCleanup = () => {
            if (cleanedUp) { return; }
            cleanedUp = true;
            clearInterval(heartbeat);
            if (tickHandler) { UnsubscribeFromTicks(symbol, tickHandler); }
          };

          controller.enqueue(encode(`data: ${JSON.stringify({ type: 'connected', symbol })}\n\n`));

          // 1. Populate with last 60 minutes of historical ticks (sampled for efficiency)
          try {
            const history = await QueryHistoryTicks(symbol, 3600);
            const sampleRate = Math.max(1, Math.floor(history.length / 720));
            for (let i = 0; i < history.length; i += sampleRate) {
              const tick = history[i];
              controller.enqueue(
                encode(`data: ${JSON.stringify({
                  type: 'tick',
                  symbol: tick.symbol,
                  exchange: 'binance',
                  price: tick.price,
                  timestamp: tick.timestamp
                })}\n\n`)
              );
            }
          } catch (err) {
            log.error(`Failed to load initial ticks history for ${symbol}: ${err.message}`);
          }

          // 2. Subscribe to live ticks via WebSocket
          tickHandler = (tick) => {
            try {
              controller.enqueue(
                encode(`data: ${JSON.stringify({ type: 'tick', ...tick })}\n\n`)
              );
            } catch {
              ensureCleanup();
            }
          };

          SubscribeToTicks(symbol, tickHandler);
          heartbeat = setInterval(() => {
            try {
              controller.enqueue(encode(`: heartbeat\n\n`));
            } catch {
              ensureCleanup();
            }
          }, 15000);

          c.req.raw.signal?.addEventListener('abort', () => {
            log.info(`SSE client disconnected for symbol: ${symbol}`);
            ensureCleanup();
          });
        },
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no',
          'Access-Control-Allow-Origin': ALLOW_ORIGIN,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      }
    );
  },

  streamWhaleAlerts: (c) => {
    const user = c.get('user');
    const userRole = user ? user.role : 'FREE';
    const isOwner = user?.username === 'owner';
    const effectiveRole = isOwner ? 'ELITE' : userRole;

    log.info(`SSE client connected for Whale Alerts. Role: ${effectiveRole}`);

    return new Response(
      new ReadableStream({
        async start(controller) {
          const encode = (data) => new TextEncoder().encode(data);
          const activeTimeouts = new Set();
          const sentAlertIds = new Set();
          let cleanedUp = false;
          let onWhaleAlerts;
          let heartbeat;

          const ensureCleanup = () => {
            if (cleanedUp) { return; }
            cleanedUp = true;
            clearInterval(heartbeat);
            if (onWhaleAlerts) { appEventBus.off('whale-alerts', onWhaleAlerts); }
            for (const timeoutId of activeTimeouts) {
              clearTimeout(timeoutId);
            }
            activeTimeouts.clear();
          };

          controller.enqueue(encode(`data: ${JSON.stringify({ type: 'connected', role: effectiveRole })}\n\n`));

          const processAndStreamAlerts = (alerts, isInitial = false) => {
            const nowSeconds = Math.floor(Date.now() / 1000);
            const tenMinutesInSeconds = 10 * 60;

            alerts.forEach((alert) => {
              if (sentAlertIds.has(alert.id)) return;

              if (effectiveRole !== 'FREE') {
                controller.enqueue(encode(`data: ${JSON.stringify({ type: isInitial ? 'initial_item' : 'alert', alert })}\n\n`));
                sentAlertIds.add(alert.id);
                return;
              }

              const timeDiff = nowSeconds - alert.timestamp;

              if (timeDiff >= tenMinutesInSeconds) {
                controller.enqueue(encode(`data: ${JSON.stringify({ type: isInitial ? 'initial_item' : 'alert', alert })}\n\n`));
                sentAlertIds.add(alert.id);
                return;
              }

              if (!isInitial) {
                const delayMs = (tenMinutesInSeconds - timeDiff) * 1000;
                const timeoutId = setTimeout(() => {
                  activeTimeouts.delete(timeoutId);
                  try {
                    controller.enqueue(encode(`data: ${JSON.stringify({ type: 'alert', alert })}\n\n`));
                    sentAlertIds.add(alert.id);
                  } catch { void 0; }
                }, delayMs);
                activeTimeouts.add(timeoutId);
              }
            });
          };

          // 1. Initial data — use cached from EventBus if fresh, else fetch once
          try {
            const lastPoll = appEventBus.getLastWhaleAlertPoll();
            const now = Date.now();
            const cached = appEventBus.getCachedWhaleAlerts();
            const initialAlerts = (cached.length > 0 && (now - lastPoll) < 65000)
              ? cached
              : await FetchWhaleAlertsLive();

            const initialDeliverables = [];
            const nowSeconds = Math.floor(Date.now() / 1000);

            initialAlerts.forEach((alert) => {
              if (effectiveRole !== 'FREE') {
                initialDeliverables.push(alert);
                sentAlertIds.add(alert.id);
                return;
              }
              if (nowSeconds - alert.timestamp >= 10 * 60) {
                initialDeliverables.push(alert);
                sentAlertIds.add(alert.id);
              }
            });

            controller.enqueue(encode(`data: ${JSON.stringify({ type: 'initial', alerts: initialDeliverables })}\n\n`));
          } catch (fetchErr) {
            log.error(`Failed to fetch initial whale alerts live for SSE stream: ${fetchErr.message}`);
            controller.enqueue(encode(`data: ${JSON.stringify({ type: 'initial', alerts: [] })}\n\n`));
          }

          // 2. Subscribe to EventBus broadcasts (1 server-side poll/60s instead of per-client)
          onWhaleAlerts = (alerts) => {
            try {
              processAndStreamAlerts([...alerts].reverse(), false);
            } catch {
              ensureCleanup();
            }
          };
          appEventBus.on('whale-alerts', onWhaleAlerts);

          heartbeat = setInterval(() => {
            try {
              controller.enqueue(encode(`: heartbeat\n\n`));
            } catch {
              ensureCleanup();
            }
          }, 15000);

          c.req.raw.signal?.addEventListener('abort', () => {
            log.info(`SSE client disconnected from Whale Alerts`);
            ensureCleanup();
          });
        },
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no',
          'Access-Control-Allow-Origin': ALLOW_ORIGIN,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      }
    );
  },

  streamOpportunities: (c) => {
    const user = c.get('user');
    const userRole = user ? user.role : 'FREE';
    const isOwner = user?.username === 'owner';
    const effectiveRole = isOwner ? 'ELITE' : userRole;

    const coinParam = c.req.query('coin');
    const coin = coinParam ? coinParam.toLowerCase() : null;
    const localOnly = c.req.query('localOnly') === 'true';
    const limit = c.req.query('limit');
    const maxLimit = limit ? Math.min(parseInt(limit), 100) : 20;

    log.info(`SSE client connected for Opportunities. Role: ${effectiveRole}, coin: ${coin}, localOnly: ${localOnly}, limit: ${maxLimit}`);

    return new Response(
      new ReadableStream({
        start(controller) {
          const encode = (data) => new TextEncoder().encode(data);
          let lastSentTimestamp = 0;
          let cleanedUp = false;
          let onOpportunities;
          let heartbeat;

          const ensureCleanup = () => {
            if (cleanedUp) { return; }
            cleanedUp = true;
            clearInterval(heartbeat);
            if (onOpportunities) { appEventBus.off('opportunities', onOpportunities); }
          };

          const getFilteredFromScan = (scan) => {
            if (!scan) return null;
            let opportunities = coin ? GetOpportunitiesForCoin(coin) : scan.topOpportunities;
            if (effectiveRole === 'FREE') {
              opportunities = opportunities.filter((op) => FREE_COINS.has(op.coin.toLowerCase()));
            }
            if (localOnly) {
              opportunities = opportunities.filter((op) => op.isLocalRoute);
            }
            return {
              scanTimestamp: scan.scanTimestamp,
              opportunities: opportunities.slice(0, maxLimit)
            };
          };

          // Send initial payload immediately
          const initial = getFilteredFromScan(GetCachedScan());
          controller.enqueue(
            encode(`data: ${JSON.stringify({ type: 'opportunities', ...(initial || { opportunities: [], scanTimestamp: Date.now() }) })}\n\n`)
          );
          if (initial) lastSentTimestamp = initial.scanTimestamp;

          // Subscribe to EventBus broadcast (1 server-side interval/2s instead of per-client)
          onOpportunities = (scan) => {
            try {
              const current = getFilteredFromScan(scan);
              if (current && current.scanTimestamp !== lastSentTimestamp) {
                controller.enqueue(
                  encode(`data: ${JSON.stringify({ type: 'opportunities', ...current })}\n\n`)
                );
                lastSentTimestamp = current.scanTimestamp;
              }
            } catch {
              ensureCleanup();
            }
          };
          appEventBus.on('opportunities', onOpportunities);

          heartbeat = setInterval(() => {
            try {
              controller.enqueue(encode(`: heartbeat\n\n`));
            } catch {
              ensureCleanup();
            }
          }, 15000);

          c.req.raw.signal?.addEventListener('abort', () => {
            log.info(`SSE client disconnected from Opportunities`);
            ensureCleanup();
          });
        },
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no',
          'Access-Control-Allow-Origin': ALLOW_ORIGIN,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      }
    );
  },

  streamLiquidations: (c) => {
    log.info(`SSE client connected for Liquidations`);

    return new Response(
      new ReadableStream({
        start(controller) {
          const encode = (data) => new TextEncoder().encode(data);
          let cleanedUp = false;
          let onLiquidation;
          let heartbeat;

          const ensureCleanup = () => {
            if (cleanedUp) { return; }
            cleanedUp = true;
            clearInterval(heartbeat);
            if (onLiquidation) { appEventBus.off('new-liquidation', onLiquidation); }
          };

          // Send connection handshake and existing cached liquidations immediately
          try {
            controller.enqueue(encode(`data: ${JSON.stringify({ type: 'connected' })}\n\n`));
            
            const initial = GetLatestLiquidations();
            if (initial && initial.length > 0) {
              controller.enqueue(
                encode(`data: ${JSON.stringify({ type: 'snapshot', liquidations: initial })}\n\n`)
              );
            }
          } catch (err) {
            log.error(`Failed to send initial liquidations: ${err.message}`);
          }

          // Subscribe to new real-time liquidations
          onLiquidation = (liquidation) => {
            try {
              controller.enqueue(
                encode(`data: ${JSON.stringify({ type: 'liquidation', liquidation })}\n\n`)
              );
            } catch {
              ensureCleanup();
            }
          };
          appEventBus.on('new-liquidation', onLiquidation);

          heartbeat = setInterval(() => {
            try {
              controller.enqueue(encode(`: heartbeat\n\n`));
            } catch {
              ensureCleanup();
            }
          }, 15000);

          c.req.raw.signal?.addEventListener('abort', () => {
            log.info(`SSE client disconnected from Liquidations`);
            ensureCleanup();
          });
        },
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no',
          'Access-Control-Allow-Origin': ALLOW_ORIGIN,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      }
    );
  }
};
