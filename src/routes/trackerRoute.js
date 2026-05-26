import { Hono } from 'hono';
import { TrackerController } from '../controllers/trackerController.js';
import { cacheMiddleware } from '../middleware/cacheMiddleware.js';
import { optionalAuth } from '../middleware/authMiddleware.js';

export const trackerRoute = new Hono();

trackerRoute.get('/price/:symbol', TrackerController.getLatestPrice);
trackerRoute.get('/price/:symbol/history', cacheMiddleware(60000), TrackerController.getPriceHistory);
trackerRoute.get('/stats/:symbol', cacheMiddleware(30000), TrackerController.getPriceStats);
trackerRoute.get('/ledger', cacheMiddleware(15000), TrackerController.getLedger);
trackerRoute.get('/heatmap', optionalAuth, TrackerController.getSpreadHeatmap);
