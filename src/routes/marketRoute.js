import { Hono } from 'hono';
import { MarketController } from '../controllers/marketController.js';
import { cacheMiddleware } from '../middleware/cacheMiddleware.js';

export const marketRoute = new Hono();

marketRoute.get('/data', cacheMiddleware(), MarketController.getMarketData);
marketRoute.get('/health', cacheMiddleware(), MarketController.getIntegrationsHealth);
marketRoute.get('/leaderboard', cacheMiddleware(5000), MarketController.getLeaderboard);
