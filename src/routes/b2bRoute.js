import { Hono } from 'hono';
import { ArbitrageController } from '../controllers/arbitrageController.js';
import { requireB2bAuth } from '../middleware/b2bAuthMiddleware.js';

export const b2bRoute = new Hono();

// Apply B2B Key Authentication to all routes in this router
b2bRoute.use('*', requireB2bAuth);

/**
 * GET /api/b2b/v1/opportunities
 * Returns B2B opportunity feed (delta-neutral/spot-to-spot spreads).
 * Query params supported: coin, limit, localOnly
 */
b2bRoute.get('/v1/opportunities', ArbitrageController.getOpportunities);

/**
 * GET /api/b2b/v1/matrix
 * Returns B2B full spread matrix.
 * Query params supported: coin, minSpread, limit
 */
b2bRoute.get('/v1/matrix', ArbitrageController.getMatrix);
