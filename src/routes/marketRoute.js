import { Hono } from 'hono';
import { MarketController } from '../adapters/controllers/MarketController.js';
import { cacheMiddleware } from '../middleware/cacheMiddleware.js';
import { optionalAuth } from '../middleware/authMiddleware.js';
import { config } from '../infrastructure/config/globalConfig.js';

export const marketRoute = new Hono();

marketRoute.get('/data', cacheMiddleware(), MarketController.getMarketData);
marketRoute.get('/health', cacheMiddleware(), MarketController.getIntegrationsHealth);
marketRoute.get('/leaderboard', cacheMiddleware(config.cache.leaderboardTtlMs), MarketController.getLeaderboard);
marketRoute.get('/rate', cacheMiddleware(config.cache.rateTtlMs), MarketController.getExchangeRate);
marketRoute.get('/best-time', cacheMiddleware(config.cache.analyticsTtlMs), MarketController.getBestTimeAnalytics);
marketRoute.get('/fees', cacheMiddleware(config.cache.feesTtlMs), MarketController.getWithdrawalFees);
marketRoute.get('/allocator', optionalAuth, MarketController.getCapitalAllocation);
marketRoute.get('/whale-alerts', optionalAuth, MarketController.getWhaleAlerts);
marketRoute.get('/funding', optionalAuth, MarketController.getFundingRates);
marketRoute.get('/liquidations', optionalAuth, MarketController.getLiquidations);
marketRoute.get('/slippage', optionalAuth, MarketController.getSlippageEstimation);

