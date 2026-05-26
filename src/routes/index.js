import { Hono } from 'hono';
import { marketRoute } from './marketRoute.js';
import { trackerRoute } from './trackerRoute.js';
import { streamRoute } from './streamRoute.js';
import { ruleRoute } from './ruleRoute.js';
import { arbitrageRoute } from './arbitrageRoute.js';
import { authRoute } from './authRoute.js';
import { paymentRoute } from './paymentRoute.js';
import { watchlistRoute } from './watchlistRoute.js';
import { RuleController } from '../controllers/ruleController.js';

import { rateLimiter } from '../middleware/rateLimiter.js';
import { optionalAuth } from '../middleware/authMiddleware.js';

export const router = new Hono();

// Apply global rate limiter to all API endpoints (max 120 req/min per client IP)
router.use('*', rateLimiter());

// Mount authentication and payment routes
router.route('/auth', authRoute);
router.route('/payment', paymentRoute);
router.route('/watchlist', watchlistRoute);

// Apply optional auth for matrix scanner, opportunities, and rule backtest gating
router.use('/arbitrage/*', optionalAuth);
router.use('/rules', optionalAuth);
router.use('/rules/*', optionalAuth);
router.use('/backtest', optionalAuth);

router.route('/market', marketRoute);
router.route('/tracker', trackerRoute);
router.route('/stream', streamRoute);
router.route('/rules', ruleRoute);
router.route('/arbitrage', arbitrageRoute);
router.post('/backtest', RuleController.runBacktest);

