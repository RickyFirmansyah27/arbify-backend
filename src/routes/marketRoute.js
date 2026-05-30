import { Hono } from 'hono';
import { MarketController } from '../controllers/marketController.js';
import { cacheMiddleware } from '../middleware/cacheMiddleware.js';
import { optionalAuth } from '../middleware/authMiddleware.js';

export const marketRoute = new Hono();

marketRoute.get('/data', cacheMiddleware(), MarketController.getMarketData);
marketRoute.get('/health', cacheMiddleware(), MarketController.getIntegrationsHealth);
marketRoute.get('/leaderboard', cacheMiddleware(5000), MarketController.getLeaderboard);
// BUG-11 fix: expose backend-cached USD/IDR rate so frontend doesn't fetch independently
marketRoute.get('/rate', cacheMiddleware(600000), MarketController.getExchangeRate);
marketRoute.get('/best-time', cacheMiddleware(300000), MarketController.getBestTimeAnalytics);
marketRoute.get('/fees', cacheMiddleware(86400000), MarketController.getWithdrawalFees);
marketRoute.get('/allocator', optionalAuth, MarketController.getCapitalAllocation);
marketRoute.get('/whale-alerts', optionalAuth, MarketController.getWhaleAlerts);
marketRoute.get('/funding', optionalAuth, MarketController.getFundingRates);
marketRoute.get('/liquidations', optionalAuth, MarketController.getLiquidations);
marketRoute.get('/slippage', optionalAuth, MarketController.getSlippageEstimation);

