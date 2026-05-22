import { Hono } from 'hono';
import { marketRoute } from './marketRoute.js';
import { trackerRoute } from './trackerRoute.js';
import { streamRoute } from './streamRoute.js';

export const router = new Hono();

router.route('/', marketRoute);
router.route('/', trackerRoute);
router.route('/', streamRoute);
