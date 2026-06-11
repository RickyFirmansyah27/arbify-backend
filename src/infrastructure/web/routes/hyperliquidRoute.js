import { Hono } from 'hono';
import { HyperliquidController } from '../../../adapters/controllers/HyperliquidController.js';
import { cacheMiddleware } from '../../middleware/cacheMiddleware.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { config } from '../../config/globalConfig.js';

export const hyperliquidRoute = new Hono();

hyperliquidRoute.get('/traders', cacheMiddleware(config.cache.leaderboardTtlMs), HyperliquidController.getTopTraders);
hyperliquidRoute.get('/trader/:address', cacheMiddleware(config.cache.statsTtlMs), HyperliquidController.getTraderDetail);
hyperliquidRoute.get('/trader/:address/trades', cacheMiddleware(config.cache.statsTtlMs), HyperliquidController.getTraderTrades);
hyperliquidRoute.get('/trader/:address/positions', cacheMiddleware(config.cache.statsTtlMs), HyperliquidController.getTraderPositions);
hyperliquidRoute.post('/follow', requireAuth, HyperliquidController.toggleFollow);
