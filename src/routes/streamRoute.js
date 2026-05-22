import { Hono } from 'hono';
import { StreamController } from '../controllers/wsController.js';

export const streamRoute = new Hono();

streamRoute.get('/stream', StreamController.streamTicks);
