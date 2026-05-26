import { cors } from "hono/cors";
import { createFactory } from "hono/factory";
import { serve } from '@hono/node-server';
import { httpLogger } from './middleware/httpLogger.js';
import { ErrorHandler } from './middleware/errorHandler.js';
import { BaseResponse } from './helper/baseResponse.js';
import { router } from './routes/index.js';
import { Logger } from './helper/logger.js';
import { checkDbHealth, DeleteOlderRealtimeTicks, DeleteOlderTicks, DeleteOlderHistoricalKlines } from './service/dbService.js';
import { StartPricePoller } from './service/aggregatorService.js';
import { InitBinanceWebSocket } from './service/binanceService.js';
import { SyncHistoricalData, SyncHistoricalKlines } from './service/historicalService.js';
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

SyncHistoricalData().catch((err) => {
  log.error(`Startup historical sync failed: ${err.message}`);
});

SyncHistoricalKlines().catch((err) => {
  log.error(`Startup 30-day historical klines sync failed: ${err.message}`);
});

globalThis.setInterval(() => {
  SyncHistoricalData().catch((err) => {
    log.error(`Periodic historical sync failed: ${err.message}`);
  });
}, 900000);

globalThis.setInterval(() => {
  DeleteOlderRealtimeTicks().catch((err) => {
    log.error(`Periodic realtime ticks cleanup failed: ${err.message}`);
  });
}, config.db.realtimeCleanupIntervalMs);
globalThis.setInterval(() => {
  DeleteOlderTicks().catch((err) => {
    log.error(`Periodic ledger ticks cleanup failed: ${err.message}`);
  });
}, config.db.ledgerCleanupIntervalMs);
globalThis.setInterval(() => {
  DeleteOlderHistoricalKlines().catch((err) => {
    log.error(`Periodic historical klines cleanup failed: ${err.message}`);
  });
}, config.db.historicalCleanupIntervalMs);

serve({
  fetch: app.fetch,
  port: Number(PORT),
  hostname: '0.0.0.0',
}, (info) => {
  log.info(`Server is running on http://localhost:${info.port}`);
});

export default app;
