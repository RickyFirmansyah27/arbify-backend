import { AddWatchlistItem, GetWatchlistByUser, DeleteWatchlistItem, UpdateWatchlistThreshold } from '../service/dbService.js';
import { GetCachedScan } from '../service/scannerService.js';
import { GetCachedMarketData } from '../service/aggregatorService.js';
import { BaseResponse } from '../helper/baseResponse.js';

// L1 Watchlist Cache per User (TTL 30 seconds) to avoid DB spam on fast frontend polls
const watchlistCache = new Map();
const WATCHLIST_CACHE_TTL_MS = 30_000;

export const WatchlistController = {
  getWatchlist: async (c) => {
    try {
      const user = c.get('user');
      if (!user || !user.id) {
        return BaseResponse(c, 'Otorisasi diperlukan.', 'unauthorized');
      }

      const cacheKey = `user:${user.id}`;
      const cached = watchlistCache.get(cacheKey);
      const now = Date.now();

      if (cached && (now - cached.timestamp < WATCHLIST_CACHE_TTL_MS)) {
        return BaseResponse(c, 'Watchlist retrieved successfully (cached)', 'success', cached.data);
      }

      const watchlist = await GetWatchlistByUser(user.id);
      const scan = GetCachedScan();
      const marketData = GetCachedMarketData();

      const enriched = watchlist.map((item) => {
        const coin = item.coin.toLowerCase();
        let bestOp = null;

        // Try to find in scanner matrix first (gives full price + spread + score!)
        if (scan && scan.matrix) {
          bestOp = scan.matrix.find((op) => op.coin === coin && op.isProfitable);
          if (!bestOp) {
            bestOp = scan.matrix.find((op) => op.coin === coin);
          }
        }

        if (bestOp) {
          return {
            id: item.id,
            coin: item.coin.toUpperCase(),
            threshold_score: item.threshold_score,
            created_at: item.created_at,
            price: bestOp.buyPriceDisplay,
            currency: bestOp.buyCurrency,
            score: bestOp.score,
            scoreCategory: bestOp.scoreCategory,
            spread: bestOp.netProfitPct,
            isProfitable: bestOp.isProfitable,
            buyExchange: bestOp.buyExchange,
            sellExchange: bestOp.sellExchange,
          };
        }

        // Fallback to market data aggregator if no active matrix opportunity
        let price = null;
        let currency = 'USDT';
        if (marketData) {
          const coinData = marketData[coin + 'usdt'];
          if (coinData) {
            price = coinData.binance || coinData.bybit || coinData.gateio || null;
          }
        }

        return {
          id: item.id,
          coin: item.coin.toUpperCase(),
          threshold_score: item.threshold_score,
          created_at: item.created_at,
          price: price,
          currency: currency,
          score: null,
          scoreCategory: 'WEAK',
          spread: 0,
          isProfitable: false,
          buyExchange: '—',
          sellExchange: '—',
        };
      });

      watchlistCache.set(cacheKey, { data: enriched, timestamp: now });
      return BaseResponse(c, 'Watchlist retrieved successfully', 'success', enriched);
    } catch (err) {
      return BaseResponse(c, 'Failed to retrieve watchlist', 'internalServerError');
    }
  },

  addWatchlist: async (c) => {
    try {
      const user = c.get('user');
      if (!user || !user.id) {
        return BaseResponse(c, 'Otorisasi diperlukan.', 'unauthorized');
      }

      const { coin, threshold_score } = await c.req.json();
      if (!coin) {
        return BaseResponse(c, 'Nama koin wajib diisi.', 'badRequest');
      }

      const currentWatchlist = await GetWatchlistByUser(user.id);

      // Enforce quota limits based on tier
      const coinCount = currentWatchlist.length;
      let limit = 999999; // Unlimited
      if (user.role === 'FREE') {
        limit = 3;
      }
      if (user.role === 'STARTER') {
        limit = 10;
      }

      // Allow owner full access
      if (user.username === 'owner') limit = 999999;

      if (coinCount >= limit) {
        return BaseResponse(
          c,
          `Batas kuota watchlist tercapai (${limit} koin untuk tier ${user.role}). Silakan upgrade untuk menambah lebih banyak!`,
          'forbidden'
        );
      }

      // Check duplicate
      const duplicate = currentWatchlist.some((item) => item.coin.toLowerCase() === coin.toLowerCase());
      if (duplicate) {
        return BaseResponse(c, 'Koin ini sudah ada di watchlist Anda.', 'badRequest');
      }

      // Limit score alerts to STARTER+
      const threshold = (user.role === 'FREE' && user.username !== 'owner') ? null : (threshold_score || null);

      await AddWatchlistItem(user.id, coin, threshold);

      watchlistCache.delete(`user:${user.id}`);
      return BaseResponse(c, 'Koin berhasil ditambahkan ke watchlist.', 'success');
    } catch (err) {
      return BaseResponse(c, 'Gagal menambahkan koin ke watchlist.', 'internalServerError');
    }
  },

  deleteWatchlist: async (c) => {
    try {
      const user = c.get('user');
      if (!user || !user.id) {
        return BaseResponse(c, 'Otorisasi diperlukan.', 'unauthorized');
      }

      const coin = c.req.param('coin');
      if (!coin) {
        return BaseResponse(c, 'Nama koin tidak ditemukan.', 'badRequest');
      }

      await DeleteWatchlistItem(user.id, coin);

      watchlistCache.delete(`user:${user.id}`);
      return BaseResponse(c, 'Koin berhasil dihapus dari watchlist.', 'success');
    } catch (err) {
      return BaseResponse(c, 'Gagal menghapus koin dari watchlist.', 'internalServerError');
    }
  },

  updateThreshold: async (c) => {
    try {
      const user = c.get('user');
      if (!user || !user.id) {
        return BaseResponse(c, 'Otorisasi diperlukan.', 'unauthorized');
      }

      const coin = c.req.param('coin');
      const { threshold_score } = await c.req.json();

      if (!coin) {
        return BaseResponse(c, 'Nama koin tidak ditemukan.', 'badRequest');
      }

      // Starter+ only gating
      if (user.role === 'FREE' && user.username !== 'owner') {
        return BaseResponse(c, 'Fitur alert score hanya tersedia untuk tier STARTER ke atas.', 'forbidden');
      }

      await UpdateWatchlistThreshold(user.id, coin, threshold_score || null);

      watchlistCache.delete(`user:${user.id}`);
      return BaseResponse(c, 'Threshold score berhasil diperbarui.', 'success');
    } catch (err) {
      return BaseResponse(c, 'Gagal memperbarui threshold score.', 'internalServerError');
    }
  },
};
