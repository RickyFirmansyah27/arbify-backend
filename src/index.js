import { cors } from "hono/cors";
import { createFactory } from "hono/factory";
import { serve } from '@hono/node-server';
import { httpLogger } from './middleware/httpLogger.js';
import { ErrorHandler } from './middleware/errorHandler.js';
import { BaseResponse } from './helper/baseResponse.js';
import { router } from './routes/index.js';
import { Logger } from './helper/logger.js';
import { checkDbHealth, DeleteOlderTicks, DeleteOlderHistoricalKlines } from './service/dbService.js';
import { StartPricePoller } from './service/aggregatorService.js';
import { InitBinanceWebSocket, CloseBinanceWebSocket } from './service/binanceService.js';
import { InitBybitWebSocket, CloseBybitWebSocket } from './service/bybitService.js';
import { SyncHistoricalData, SyncHistoricalKlines } from './service/historicalService.js';
import { StartSpreadScanner } from './service/scannerService.js';
import { config } from "./config/globalConfig.js";

const log = Logger.with('Qrypto');
const PORT = process.env.PORT || 3000;
const factory = createFactory();
const app = factory.createApp();

app.use('*', cors({
  origin: (origin, c) => {
    const originUrl = c.env?.ALLOW_ORIGIN || '*';
    return originUrl;
  }
}));
app.use("*", httpLogger);
app.route('/api', router);
app.onError(ErrorHandler);
app.notFound((c) => BaseResponse(c, 'Not Found', 'notFound'));

const dbConnected = await checkDbHealth();
if (!dbConnected) {
  log.error('Database connection failed');
  process.exit(1);
}
log.info('Database connection successful');

StartPricePoller();
InitBinanceWebSocket();
InitBybitWebSocket();

// Start the spread matrix scanner (reads from memory — no HTTP cost)
globalThis.setTimeout(() => {
  StartSpreadScanner();
}, 5000); // slight delay so initial price poll can complete first

globalThis.setTimeout(() => {
  log.info('Starting delayed historical data sync in background...');
  SyncHistoricalData().catch((err) => {
    log.error(`Startup historical sync failed: ${err.message}`);
  });

  SyncHistoricalKlines().catch((err) => {
    log.error(`Startup 30-day historical klines sync failed: ${err.message}`);
  });
}, 10000);

const historicalSyncIntervalId = globalThis.setInterval(() => {
  SyncHistoricalData().catch((err) => {
    log.error(`Periodic historical sync failed: ${err.message}`);
  });
}, 900000);

const ledgerCleanupIntervalId = globalThis.setInterval(() => {
  DeleteOlderTicks().catch((err) => {
    log.error(`Periodic ledger ticks cleanup failed: ${err.message}`);
  });
}, config.db.ledgerCleanupIntervalMs);

const historicalCleanupIntervalId = globalThis.setInterval(() => {
  DeleteOlderHistoricalKlines().catch((err) => {
    log.error(`Periodic historical klines cleanup failed: ${err.message}`);
  });
}, config.db.historicalCleanupIntervalMs);

// ─── Graceful shutdown (Fly.io sends SIGTERM before stopping the machine) ─────
const shutdown = (signal) => {
  log.info(`${signal} received — shutting down gracefully...`);
  clearInterval(historicalSyncIntervalId);
  clearInterval(ledgerCleanupIntervalId);
  clearInterval(historicalCleanupIntervalId);
  CloseBinanceWebSocket();
  CloseBybitWebSocket();
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

serve({
  fetch: app.fetch,
  port: Number(PORT),
  hostname: '0.0.0.0',
}, (info) => {
  log.info(`Server is running on http://localhost:${info.port}`);
});

export default app;
