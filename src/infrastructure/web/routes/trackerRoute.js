import { Hono } from 'hono';
import { TrackerController } from '../../../adapters/controllers/TrackerController.js';
import { cacheMiddleware } from '../../middleware/cacheMiddleware.js';
import { optionalAuth } from '../../middleware/authMiddleware.js';
import { config } from '../../config/globalConfig.js';

export const trackerRoute = new Hono();

trackerRoute.get('/price/:symbol', TrackerController.getLatestPrice);
trackerRoute.get('/price/:symbol/history', cacheMiddleware(config.cache.historyTtlMs), TrackerController.getPriceHistory);
trackerRoute.get('/stats/:symbol', cacheMiddleware(config.cache.statsTtlMs), TrackerController.getPriceStats);
trackerRoute.get('/ledger', cacheMiddleware(config.cache.ledgerTtlMs), TrackerController.getLedger);
trackerRoute.get('/heatmap', optionalAuth, TrackerController.getSpreadHeatmap);
