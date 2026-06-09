import { Hono } from 'hono';
import { ArbitrageController } from '../../../adapters/controllers/ArbitrageController.js';
import { cacheMiddleware } from '../../middleware/cacheMiddleware.js';

export const arbitrageRoute = new Hono();

// Full NxN spread matrix (optional coin + minSpread + limit filters)
arbitrageRoute.get('/matrix', cacheMiddleware(5000), ArbitrageController.getMatrix);

// Top profitable opportunities (optional coin + localOnly + limit filters)
arbitrageRoute.get('/opportunities', cacheMiddleware(5000), ArbitrageController.getOpportunities);
