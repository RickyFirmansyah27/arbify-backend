import { SubscribeToTicks, UnsubscribeFromTicks } from '../service/binanceService.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('StreamController');
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || '*';

const VALID_SYMBOLS = new Set(['btcusdt', 'ethusdt', 'bnbusdt', 'solusdt']);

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
        start(controller) {
          const encode = (data) => new TextEncoder().encode(data);

          controller.enqueue(encode(`data: ${JSON.stringify({ type: 'connected', symbol })}\n\n`));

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
};
