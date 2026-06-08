import { Hono } from 'hono';
import { StreamController } from '../controllers/wsController.js';
import { optionalAuth } from '../middleware/authMiddleware.js';

export const streamRoute = new Hono();

streamRoute.get('/', StreamController.streamTicks);
streamRoute.get('/whale-alerts', optionalAuth, StreamController.streamWhaleAlerts);
streamRoute.get('/opportunities', optionalAuth, StreamController.streamOpportunities);

