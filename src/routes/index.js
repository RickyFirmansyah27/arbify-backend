import { Hono } from 'hono';
import { marketRoute } from './marketRoute.js';
import { trackerRoute } from './trackerRoute.js';
import { streamRoute } from './streamRoute.js';

export const router = new Hono();

router.route('/market', marketRoute);
router.route('/tracker', trackerRoute);
router.route('/stream', streamRoute);

