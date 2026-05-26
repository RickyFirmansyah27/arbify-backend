import { Hono } from 'hono';
import { marketRoute } from './marketRoute.js';
import { trackerRoute } from './trackerRoute.js';
import { streamRoute } from './streamRoute.js';
import { ruleRoute } from './ruleRoute.js';
import { arbitrageRoute } from './arbitrageRoute.js';
import { RuleController } from '../controllers/ruleController.js';

export const router = new Hono();

router.route('/market', marketRoute);
router.route('/tracker', trackerRoute);
router.route('/stream', streamRoute);
router.route('/rules', ruleRoute);
router.route('/arbitrage', arbitrageRoute);
router.post('/backtest', RuleController.runBacktest);

