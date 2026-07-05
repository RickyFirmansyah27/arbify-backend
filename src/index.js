import 'dotenv/config';
import { Hono } from 'hono';
import { cors } from "hono/cors";
import { secureHeaders } from 'hono/secure-headers';
import { serve } from '@hono/node-server';
import { httpLogger } from './infrastructure/middleware/httpLogger.js';
import { ErrorHandler } from './infrastructure/middleware/errorHandler.js';
import { BaseResponse } from './shared/utils/baseResponse.js';
import { router } from './infrastructure/web/routes/index.js';
import { Logger } from './infrastructure/logger/index.js';
import { checkDbHealth } from './infrastructure/database/dbService.js';
import { initializeApp } from './infrastructure/startup/startupService.js';
import { redisPing } from './infrastructure/config/redis.js';

const log = Logger.with('Arbify');
const PORT = process.env.PORT || 8080;
const app = new Hono();

// Enforce standard secure headers for live protection
app.use('*', secureHeaders());

// Configure dynamic CORS matching allowed frontend domains
app.use('*', cors({
  origin: (origin, c) => {
    const raw = process.env.ALLOW_ORIGIN || c.env?.ALLOW_ORIGIN;
    if (!raw) return null;                     // reject when no explicit config
    const allowed = raw.split(',').map(s => s.trim());
    if (!origin) return allowed[0];            // server-to-server → use first allowed
    if (allowed.includes(origin)) return origin;
    return null;                               // reject unknown origins
  },
  credentials: true
}));

// Core request logging middleware
app.use("*", httpLogger);
app.get('/api/health', async (c) => {
  const dbConnected = await checkDbHealth();
  const redisConnected = await redisPing();
  const isUp = dbConnected;
  return c.json({
    status: isUp ? 'UP' : 'DOWN',
    database: dbConnected ? 'ONLINE' : 'OFFLINE',
    redis: redisConnected ? 'ONLINE' : 'OFFLINE',
    timestamp: new Date().toISOString()
  }, isUp ? 200 : 503);
});

app.route('/api', router);
app.onError(ErrorHandler);
app.notFound((c) => {
  return BaseResponse(c, 'Not Found', 'notFound');
});

if (process.env.NODE_ENV !== 'test') {
  // Jalankan server HTTP terlebih dahulu agar Fly.io proxy langsung terhubung (mencegah warning port block)
  serve({
    fetch: app.fetch,
    port: Number(PORT),
    hostname: '0.0.0.0',
  }, (info) => {
    log.info(`Server is running on http://localhost:${info.port}`);
  });

  // Jalankan inisialisasi database dan scheduler secara asinkronus (non-blocking)
  initializeApp().catch((err) => {
    log.error(`Initialization failed: ${err.message}`);
  });
}

export default app;
