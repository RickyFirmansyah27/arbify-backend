import { Hono } from 'hono';
import { TrackerController } from '../controllers/trackerController.js';

export const trackerRoute = new Hono();

trackerRoute.get('/price/:symbol', TrackerController.getLatestPrice);
trackerRoute.get('/price/:symbol/history', TrackerController.getPriceHistory);
trackerRoute.get('/stats/:symbol', TrackerController.getPriceStats);
trackerRoute.get('/ledger', TrackerController.getLedger);
