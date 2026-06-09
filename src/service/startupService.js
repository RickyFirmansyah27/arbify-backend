import 'dotenv/config';
import { Logger } from '../infrastructure/logger/index.js';
import { checkDbHealth, RunMigration } from './dbService.js';
import { startAllSchedulers, stopAllSchedulers } from './schedulerService.js';
import { redisPing } from '../infrastructure/config/redis.js';

const log = Logger.with('StartupService');

const handleShutdown = async (signal) => {
  log.info(`${signal} received — starting graceful shutdown process...`);
  await stopAllSchedulers(signal);
  process.exit(0);
};

export const runStartupChecks = async () => {
  // ─── Security Startup Checks ─────────────────────────────────────────────────
  if (!process.env.JWT_SECRET) {
    log.warn('⚠️  [SECURITY] JWT_SECRET env var is NOT set! Using insecure hardcoded fallback.');
    log.warn('⚠️  [SECURITY] Set JWT_SECRET in your .env or Fly.io secrets before going live!');
  }
  if (!process.env.ALLOW_ORIGIN) {
    log.warn('⚠️  [SECURITY] ALLOW_ORIGIN is not set — CORS is open to all origins (*).');
    log.warn('⚠️  [SECURITY] Set ALLOW_ORIGIN to your frontend URL before going live!');
  }
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    log.warn('⚠️  [EMAIL] SMTP_USER or SMTP_PASS not set — email verification will not work!');
    log.warn('⚠️  [EMAIL] Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS in .env');
  }

  // ─── Database connectivity & migrations ──────────────────────────────────────
  const dbConnected = await checkDbHealth();
  if (!dbConnected) {
    log.error('⚠️ [DATABASE] Database connection failed on startup!');
    log.error('⚠️ [DATABASE] Ensure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are correctly configured.');
    log.error('⚠️ [DATABASE] The server will start, but database-dependent features will be offline.');
  }

  if (dbConnected) {
    log.info('Database connection successful');
    try {
      await RunMigration();
      log.info('Database migration check complete');
    } catch (err) {
      log.error(`⚠️ [MIGRATION] Migration failed on startup: ${err.message}`);
    }
  }

  // ─── Redis connectivity check ────────────────────────────────────────────
  const redisConnected = await redisPing();
  if (redisConnected) {
    log.info('Redis connection successful');
  } else {
    log.warn('⚠️ [REDIS] Redis is not configured or unreachable — rate limiting & token blacklist will fall back to in-memory');
  }

  // ─── Start background schedulers ─────────────────────────────────────────────
  startAllSchedulers();

  // ─── Register Graceful Shutdown Hooks ────────────────────────────────────────
  process.on('SIGTERM', () => {
    handleShutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    handleShutdown('SIGINT');
  });
};
