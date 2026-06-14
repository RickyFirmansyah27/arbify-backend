import { Hono } from 'hono';
import { StreamController } from '../../../adapters/controllers/StreamController.js';
import { optionalAuth, requireAuth } from '../../middleware/authMiddleware.js';
import { rateLimiter } from '../../middleware/rateLimiter.js';

export const streamRoute = new Hono();

streamRoute.get('/', StreamController.streamTicks);
streamRoute.get('/whale-alerts', optionalAuth, StreamController.streamWhaleAlerts);
streamRoute.get('/opportunities', optionalAuth, StreamController.streamOpportunities);
streamRoute.get('/liquidations', rateLimiter(), requireAuth, StreamController.streamLiquidations);
