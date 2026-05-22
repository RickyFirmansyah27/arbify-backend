import { Hono } from 'hono';
import { MarketController } from '../controllers/marketController.js';

export const marketRoute = new Hono();

marketRoute.get('/data', MarketController.getMarketData);
marketRoute.get('/health', MarketController.getIntegrationsHealth);
