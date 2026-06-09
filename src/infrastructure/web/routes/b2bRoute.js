import { Hono } from 'hono';
import { ArbitrageController } from '../../../adapters/controllers/ArbitrageController.js';
import { requireB2bAuth } from '../../middleware/b2bAuthMiddleware.js';

export const b2bRoute = new Hono();

// Apply B2B Key Authentication to all routes in this router
b2bRoute.use('*', requireB2bAuth);

b2bRoute.get('/v1/opportunities', ArbitrageController.getOpportunities);
b2bRoute.get('/v1/matrix', ArbitrageController.getMatrix);
