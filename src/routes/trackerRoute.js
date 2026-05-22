import { Hono } from 'hono';
import { TrackerController } from '../controllers/trackerController.js';
import { cacheMiddleware } from '../middleware/cacheMiddleware.js';

export const trackerRoute = new Hono();

trackerRoute.get('/price/:symbol', TrackerController.getLatestPrice);
trackerRoute.get('/price/:symbol/history', TrackerController.getPriceHistory);
trackerRoute.get('/stats/:symbol', cacheMiddleware(30000), TrackerController.getPriceStats);
trackerRoute.get('/ledger', cacheMiddleware(15000), TrackerController.getLedger);
