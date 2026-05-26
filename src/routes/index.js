import { Hono } from 'hono';
import { marketRoute } from './marketRoute.js';
import { trackerRoute } from './trackerRoute.js';
import { streamRoute } from './streamRoute.js';
import { ruleRoute } from './ruleRoute.js';
import { arbitrageRoute } from './arbitrageRoute.js';
import { RuleController } from '../controllers/ruleController.js';

import { rateLimiter } from '../middleware/rateLimiter.js';

export const router = new Hono();

// Apply global rate limiter to all API endpoints (max 120 req/min per client IP)
router.use('*', rateLimiter());

router.route('/market', marketRoute);
router.route('/tracker', trackerRoute);
router.route('/stream', streamRoute);
router.route('/rules', ruleRoute);
router.route('/arbitrage', arbitrageRoute);
router.post('/backtest', RuleController.runBacktest);

