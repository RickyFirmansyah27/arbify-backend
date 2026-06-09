import { GetMarketDataFromSources, CheckIntegrationsHealth, GetCachedUSDIDR } from '../service/aggregatorService.js';
import { QueryLeaderboardRoutes, QueryLeaderboardCoins, GetBestTimeAnalytics } from '../service/dbService.js';
import { FetchWhaleAlertsLive } from '../service/whaleAlertService.js';
import { WITHDRAWAL_FEES } from '../infrastructure/config/feeConfig.js';
import { GetFundingRates } from '../service/fundingService.js';
import { GetLatestLiquidations } from '../service/liquidationService.js';
import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../infrastructure/logger/index.js';
import { calculateSlippage } from '../service/slippageService.js';
import orderBy from 'lodash/orderBy.js';

const log = Logger.with('MarketController');

// ─── Leaderboard In-Memory Cache (BTN-05 fix) ──────────────────────────────────
// Refresh every 6 hours to optimize Turso DB reads (data 24h is slow-moving)
let leaderboardCache = null;
let leaderboardLastFetch = 0;
const LEADERBOARD_TTL_MS = 21600000;

const refreshLeaderboardCache = async () => {
  const [routes, coins] = await Promise.all([
    QueryLeaderboardRoutes(24),
    QueryLeaderboardCoins(24)
  ]);
  leaderboardCache = {
    routes: routes.map(item => ({
      buyExchange: item.best_buy_provider,
      sellExchange: item.best_sell_provider,
      frequency: item.frequency,
      avgSpread: parseFloat(Number(item.avg_spread || 0).toFixed(4))
    })),
    hotCoins: coins.map(item => ({
      coin: String(item.symbol).replace('usdt', '').toLowerCase(),
      frequency: item.frequency
    }))
  };
  leaderboardLastFetch = Date.now();
};

export const MarketController = {
  getMarketData: async (c) => {
    try {
      const data = await GetMarketDataFromSources();
      return BaseResponse(c, 'Successfully retrieved market data', 'success', data);
    } catch {
      return BaseResponse(c, 'Failed to fetch market data', 'internalServerError');
    }
  },
  getIntegrationsHealth: async (c) => {
    try {
      const data = await CheckIntegrationsHealth();
      return BaseResponse(c, 'Successfully retrieved integrations health', 'success', data);
    } catch {
      return BaseResponse(c, 'Failed to fetch integrations health', 'internalServerError');
    }
  },
  getLeaderboard: async (c) => {
    try {
      const now = Date.now();
      if (!leaderboardCache || now - leaderboardLastFetch > LEADERBOARD_TTL_MS) {
        await refreshLeaderboardCache();
      }
      return BaseResponse(c, 'Successfully retrieved leaderboard statistics', 'success', leaderboardCache);
    } catch (err) {
      log.error(`Leaderboard fetch failed: ${err.message}`);
      return BaseResponse(c, `Failed to fetch leaderboard: ${err.message}`, 'internalServerError');
    }
  },

  /**
   * BUG-11 fix: expose backend cached USD/IDR rate so frontend doesn't
   * need to independently call er-api.com (eliminating rate discrepancy).
   */
  getExchangeRate: (c) => {
    const rate = GetCachedUSDIDR();
    return BaseResponse(c, 'USD/IDR rate retrieved from backend cache', 'success', { usdIdrRate: rate });
  },

  getBestTimeAnalytics: async (c) => {
    try {
      const symbol = c.req.query('symbol') || 'BTCUSDT';
      const lookbackDays = Number(c.req.query('lookbackDays')) || 7;
      const data = await GetBestTimeAnalytics(symbol, lookbackDays);
      return BaseResponse(c, 'Successfully retrieved best time to trade analytics', 'success', data);
    } catch (err) {
      log.error(`Best time analytics fetch failed: ${err.message}`);
      return BaseResponse(c, `Failed to fetch best time analytics: ${err.message}`, 'internalServerError');
    }
  },

  getWithdrawalFees: (c) => {
    return BaseResponse(c, 'Successfully retrieved withdrawal fees data', 'success', WITHDRAWAL_FEES);
  },

  getCapitalAllocation: async (c) => {
    try {
      const user = c.get('user');
      // Hanya untuk PRO+ (PRO atau ELITE)
      if (!user || user.role === 'FREE' || user.role === 'STARTER') {
        return BaseResponse(c, 'Gagal menghitung alokasi modal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.', 'forbidden');
      }

      const capitalIdr = Number(c.req.query('capital')) || 10000000; // default 10jt IDR

      // Ambil data leaderboard 24 jam terakhir
      const now = Date.now();
      if (!leaderboardCache || now - leaderboardLastFetch > LEADERBOARD_TTL_MS) {
        await refreshLeaderboardCache();
      }

      const routes = leaderboardCache.routes;
      if (!routes || routes.length === 0) {
        // Fallback jika database stats masih kosong/baru
        const fallbackAllocation = [
          { exchange: 'Indodax', percentage: 40, amount: capitalIdr * 0.4 },
          { exchange: 'Reku', percentage: 30, amount: capitalIdr * 0.3 },
          { exchange: 'Binance', percentage: 20, amount: capitalIdr * 0.2 },
          { exchange: 'Pintu', percentage: 10, amount: capitalIdr * 0.1 }
        ];
        return BaseResponse(c, 'Rekomendasi alokasi modal (default fallback)', 'success', fallbackAllocation);
      }

      const exchangeCounts = {};
      let totalScore = 0;

      routes.forEach(route => {
        const buyEx = route.buyExchange.toLowerCase();
        const sellEx = route.sellExchange.toLowerCase();
        const weight = route.frequency;

        exchangeCounts[buyEx] = (exchangeCounts[buyEx] || 0) + weight;
        exchangeCounts[sellEx] = (exchangeCounts[sellEx] || 0) + weight;
        totalScore += weight * 2;
      });

      const allocation = orderBy(
        Object.entries(exchangeCounts).map(([exchange, score]) => {
          const percentage = parseFloat(((score / totalScore) * 100).toFixed(2));
          const amount = parseFloat(((score / totalScore) * capitalIdr).toFixed(2));
          return {
            exchange: exchange.charAt(0).toUpperCase() + exchange.slice(1),
            percentage,
            amount
          };
        }),
        ['percentage'],
        ['desc']
      );

      return BaseResponse(c, 'Berhasil menghitung rekomendasi alokasi modal.', 'success', allocation);
    } catch (err) {
      log.error(`Capital allocation calculation failed: ${err.message}`);
      return BaseResponse(c, `Gagal menghitung alokasi modal: ${err.message}`, 'internalServerError');
    }
  },

  getWhaleAlerts: async (c) => {
    try {
      const user = c.get('user');
      const userRole = user ? user.role : 'FREE';

      let alerts = await FetchWhaleAlertsLive();

      // Free user gating: 10-minute delay check
      if (userRole === 'FREE') {
        const tenMinutesAgo = Math.floor((Date.now() - 10 * 60 * 1000) / 1000);
        alerts = alerts.filter(a => a.timestamp <= tenMinutesAgo);
      }

      return BaseResponse(c, 'Successfully retrieved whale alerts', 'success', alerts);
    } catch (err) {
      log.error(`Whale alerts fetch failed: ${err.message}`);
      return BaseResponse(c, `Failed to fetch whale alerts: ${err.message}`, 'internalServerError');
    }
  },

  getFundingRates: async (c) => {
    try {
      const user = c.get('user');
      const userRole = user ? user.role : 'FREE';

      if (userRole === 'FREE' || userRole === 'STARTER') {
        return BaseResponse(c, 'Gagal memuat scan funding rates. Fitur ini memerlukan paket langganan minimal tier PRO.', 'forbidden');
      }

      const rates = await GetFundingRates();
      return BaseResponse(c, 'Successfully retrieved live funding rates and APY metrics', 'success', rates);
    } catch (err) {
      log.error(`Funding rates fetch failed: ${err.message}`);
      return BaseResponse(c, `Failed to fetch funding rates: ${err.message}`, 'internalServerError');
    }
  },

  getLiquidations: async (c) => {
    try {
      const user = c.get('user');
      const userRole = user ? user.role : 'FREE';

      if (userRole === 'FREE' || userRole === 'STARTER') {
        return BaseResponse(c, 'Gagal memuat ticker likuidasi. Fitur ini memerlukan paket langganan minimal tier PRO.', 'forbidden');
      }

      const liquidations = GetLatestLiquidations();
      return BaseResponse(c, 'Successfully retrieved live liquidations', 'success', liquidations);
    } catch (err) {
      log.error(`Liquidations fetch failed: ${err.message}`);
      return BaseResponse(c, `Failed to fetch liquidations: ${err.message}`, 'internalServerError');
    }
  },

  getSlippageEstimation: async (c) => {
    try {
      const user = c.get('user');
      const userRole = user ? user.role : 'FREE';

      if (userRole === 'FREE' || userRole === 'STARTER') {
        return BaseResponse(c, 'Gagal menghitung slippage. Fitur ini memerlukan paket langganan minimal tier PRO.', 'forbidden');
      }

      const coin = c.req.query('coin');
      const buyExchange = c.req.query('buyExchange');
      const sellExchange = c.req.query('sellExchange');
      const capitalUsd = parseFloat(c.req.query('capitalUsd')) || 10000;

      if (!coin || !buyExchange || !sellExchange) {
        return BaseResponse(c, 'Parameter coin, buyExchange, dan sellExchange wajib dikirim.', 'badRequest');
      }

      const usdIdrRate = GetCachedUSDIDR();
      const result = await calculateSlippage(coin, buyExchange, sellExchange, capitalUsd, usdIdrRate);

      if (!result.success) {
        return BaseResponse(c, result.message, 'badRequest');
      }

      return BaseResponse(c, 'Berhasil menghitung estimasi slippage order book.', 'success', result);
    } catch (err) {
      log.error(`Slippage calculation failed: ${err.message}`);
      return BaseResponse(c, `Gagal menghitung slippage: ${err.message}`, 'internalServerError');
    }
  }
};

