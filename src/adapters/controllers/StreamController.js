import { SubscribeToTicks, UnsubscribeFromTicks } from '../../infrastructure/services/binanceService.js';
import { FetchWhaleAlertsLive } from '../gateways/WhaleAlertGateway.js';
import { Logger } from '../../infrastructure/logger/index.js';
import { COIN_KEYS } from '../../infrastructure/config/coinConfig.js';
import { GetCachedScan, GetOpportunitiesForCoin } from '../../core/usecases/scanner/scannerService.js';
import { QueryHistoryTicks } from '../../infrastructure/database/dbService.js';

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

          controller.enqueue(encode(`data: ${JSON.stringify({ type: 'connected', symbol })}\n\n`));

          // 1. Populate with last 5 minutes of historical ticks
          try {
            const history = await QueryHistoryTicks(symbol, 300);
            for (const tick of history) {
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
          const tickHandler = (tick) => {
            try {
              controller.enqueue(
                encode(`data: ${JSON.stringify({ type: 'tick', ...tick })}\n\n`)
              );
            } catch {
              UnsubscribeFromTicks(symbol, tickHandler);
            }
          };

          SubscribeToTicks(symbol, tickHandler);
          const heartbeat = setInterval(() => {
            try {
              controller.enqueue(encode(`: heartbeat\n\n`));
            } catch {
              clearInterval(heartbeat);
              UnsubscribeFromTicks(symbol, tickHandler);
            }
          }, 15000);

          c.req.raw.signal?.addEventListener('abort', () => {
            log.info(`SSE client disconnected for symbol: ${symbol}`);
            clearInterval(heartbeat);
            UnsubscribeFromTicks(symbol, tickHandler);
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

          // Send initial connection confirmation
          controller.enqueue(encode(`data: ${JSON.stringify({ type: 'connected', role: effectiveRole })}\n\n`));

          // Helper to process and stream alerts
          const processAndStreamAlerts = (alerts, isInitial = false) => {
            const nowSeconds = Math.floor(Date.now() / 1000);
            const tenMinutesInSeconds = 10 * 60;

            alerts.forEach((alert) => {
              // Avoid sending duplicates
              if (sentAlertIds.has(alert.id)) {
                return;
              }

              // Premium tiers: send immediately and exit
              if (effectiveRole !== 'FREE') {
                controller.enqueue(encode(`data: ${JSON.stringify({ type: isInitial ? 'initial_item' : 'alert', alert })}\n\n`));
                sentAlertIds.add(alert.id);
                return;
              }

              const timeDiff = nowSeconds - alert.timestamp;

              // FREE tier, already older than 10 minutes: send immediately
              if (timeDiff >= tenMinutesInSeconds) {
                controller.enqueue(encode(`data: ${JSON.stringify({ type: isInitial ? 'initial_item' : 'alert', alert })}\n\n`));
                sentAlertIds.add(alert.id);
                return;
              }

              // FREE tier, real-time alert (not initial): schedule it
              if (!isInitial) {
                const delayMs = (tenMinutesInSeconds - timeDiff) * 1000;
                
                const timeoutId = setTimeout(() => {
                  activeTimeouts.delete(timeoutId);
                  try {
                    controller.enqueue(encode(`data: ${JSON.stringify({ type: 'alert', alert })}\n\n`));
                    sentAlertIds.add(alert.id);
                  } catch (_) {
                    // Connection closed
                  }
                }, delayMs);

                activeTimeouts.add(timeoutId);
              }
            });
          };

          // 1. Fetch initial alerts live on connection
          try {
            const initialAlerts = await FetchWhaleAlertsLive();
            
            // Gather all immediately deliverable alerts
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

          // 2. Poll the API every 60 seconds as long as client is connected
          const pollInterval = setInterval(async () => {
            try {
              log.debug('Polling live whale alerts for connected SSE client...');
              const currentAlerts = await FetchWhaleAlertsLive();
              // Process alerts (reversing so oldest are processed first for proper scheduling order)
              processAndStreamAlerts([...currentAlerts].reverse(), false);
            } catch (err) {
              log.debug(`SSE live poll error: ${err.message}`);
            }
          }, 60000);

          // Heartbeat to keep connection alive
          const heartbeat = setInterval(() => {
            try {
              controller.enqueue(encode(`: heartbeat\n\n`));
            } catch {
              clearInterval(heartbeat);
              clearInterval(pollInterval);
            }
          }, 15000);

          c.req.raw.signal?.addEventListener('abort', () => {
            log.info(`SSE client disconnected from Whale Alerts`);
            clearInterval(pollInterval);
            clearInterval(heartbeat);
            // Cancel all pending delayed timeouts for this client
            for (const timeoutId of activeTimeouts) {
              clearTimeout(timeoutId);
            }
            activeTimeouts.clear();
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

          // Helper to fetch and filter opportunities
          const getFilteredOpportunities = () => {
            const scan = GetCachedScan();
            if (!scan) {
              return null;
            }

            let opportunities = scan.topOpportunities;

            if (coin) {
              opportunities = GetOpportunitiesForCoin(coin);
            }

            // FREE tier restriction: Only return 3 specific coins (BTC, ETH, BNB)
            if (effectiveRole === 'FREE') {
              opportunities = opportunities.filter((op) => FREE_COINS.has(op.coin.toLowerCase()));
            }

            // Local-only filter
            if (localOnly) {
              opportunities = opportunities.filter((op) => op.isLocalRoute);
            }

            return {
              scanTimestamp: scan.scanTimestamp,
              opportunities: opportunities.slice(0, maxLimit)
            };
          };

          // Send initial payload immediately
          const initial = getFilteredOpportunities();
          if (!initial) {
            controller.enqueue(
              encode(`data: ${JSON.stringify({ type: 'opportunities', opportunities: [], scanTimestamp: Date.now() })}\n\n`)
            );
          }
          if (initial) {
            controller.enqueue(
              encode(`data: ${JSON.stringify({ type: 'opportunities', ...initial })}\n\n`)
            );
            lastSentTimestamp = initial.scanTimestamp;
          }

          // Poll scannerCache in-memory every 2 seconds
          const pollInterval = setInterval(() => {
            try {
              const current = getFilteredOpportunities();
              if (current && current.scanTimestamp !== lastSentTimestamp) {
                controller.enqueue(
                  encode(`data: ${JSON.stringify({ type: 'opportunities', ...current })}\n\n`)
                );
                lastSentTimestamp = current.scanTimestamp;
              }
            } catch {
              clearInterval(pollInterval);
            }
          }, 2000);

          // Heartbeat to keep connection alive
          const heartbeat = setInterval(() => {
            try {
              controller.enqueue(encode(`: heartbeat\n\n`));
            } catch {
              clearInterval(heartbeat);
              clearInterval(pollInterval);
            }
          }, 15000);

          c.req.raw.signal?.addEventListener('abort', () => {
            log.info(`SSE client disconnected from Opportunities`);
            clearInterval(pollInterval);
            clearInterval(heartbeat);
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
