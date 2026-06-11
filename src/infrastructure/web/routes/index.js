import { Hono } from 'hono';
import { marketRoute } from './marketRoute.js';
import { trackerRoute } from './trackerRoute.js';
import { streamRoute } from './streamRoute.js';
import { arbitrageRoute } from './arbitrageRoute.js';
import { authRoute } from './authRoute.js';
import { paymentRoute } from './paymentRoute.js';
import { watchlistRoute } from './watchlistRoute.js';
import { journalRoute } from './journalRoute.js';
import { b2bRoute } from './b2bRoute.js';
import { hyperliquidRoute } from './hyperliquidRoute.js';

import { inMemoryRateLimiter } from '../../middleware/rateLimiter.js';
import { optionalAuth } from '../../middleware/authMiddleware.js';

export const router = new Hono();

// Apply global in-memory rate limiter to all API endpoints (max 120 req/min per client IP)
router.use('*', inMemoryRateLimiter());

// Mount authentication and payment routes
router.route('/auth', authRoute);
router.route('/payment', paymentRoute);
router.route('/watchlist', watchlistRoute);
router.route('/journal', journalRoute);

// Apply optional auth for matrix scanner and opportunities gating
router.use('/arbitrage/*', optionalAuth);

router.route('/market', marketRoute);
router.route('/tracker', trackerRoute);
router.route('/stream', streamRoute);
router.route('/arbitrage', arbitrageRoute);
router.route('/b2b', b2bRoute);
router.route('/hyperliquid', hyperliquidRoute);
