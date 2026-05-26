import { Hono } from 'hono';
import { WatchlistController } from '../controllers/watchlistController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

export const watchlistRoute = new Hono();

watchlistRoute.use('*', requireAuth);

watchlistRoute.get('/', WatchlistController.getWatchlist);
watchlistRoute.post('/', WatchlistController.addWatchlist);
watchlistRoute.delete('/:coin', WatchlistController.deleteWatchlist);
watchlistRoute.put('/:coin', WatchlistController.updateThreshold);
