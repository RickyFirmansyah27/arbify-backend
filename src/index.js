import { cors } from "hono/cors";
import { createFactory } from "hono/factory";
import { serve } from '@hono/node-server';
import { httpLogger } from './helper/httpLogger.js';
import { ErrorHandler } from './helper/errorHandler.js';
import { BaseResponse } from './helper/baseResponse.js';
import { router } from './routes/index.js';
import { Logger } from './helper/logger.js';
import { testDbConnection } from './service/dbService.js';
import { GetMarketDataFromSources } from './service/aggregatorService.js';
import { InitBinanceWebSocket } from './service/binanceService.js';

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

const dbConnected = testDbConnection();
if (!dbConnected) {
  log.error('Database connection failed');
  process.exit(1);
}
log.info('Database connection successful');

// Periodically poll REST API prices to keep cache fresh
const startPricePoller = () => {
  log.info('Starting periodic price poller to keep cache fresh');

  let consecutiveFailures = 0;

  const runPoller = async () => {
    try {
      const data = await GetMarketDataFromSources();

      // Check if we got any real prices back
      const hasAnyPrice = data && Object.values(data).some(
        (d) => d?.binance !== null || d?.coincap !== null || d?.coingecko !== null
      );

      if (hasAnyPrice) {
        consecutiveFailures = 0;
        setTimeout(runPoller, 15000);
      } else {
        consecutiveFailures += 1;
        const delay = Math.min(5000 * Math.pow(2, consecutiveFailures), 30000);
        log.warn(`No prices received — backing off for ${delay / 1000}s (consecutive failures: ${consecutiveFailures})`);
        setTimeout(runPoller, delay);
      }
    } catch (err) {
      consecutiveFailures += 1;
      const delay = Math.min(5000 * Math.pow(2, consecutiveFailures), 30000);
      log.error('Error in price poller execution:', err.message, `| backing off ${delay / 1000}s (failures: ${consecutiveFailures})`);
      setTimeout(runPoller, delay);
    }
  };

  runPoller();
};

startPricePoller();
InitBinanceWebSocket();

serve({
  fetch: app.fetch,
  port: Number(PORT)
}, (info) => {
  log.info(`Server is running on http://localhost:${info.port}`);
});

export default app;


