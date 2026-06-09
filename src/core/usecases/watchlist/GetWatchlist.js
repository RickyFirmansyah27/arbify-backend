import { UnauthorizedError } from '../../../shared/utils/customErrors.js';
import { GetWatchlistByUser } from '../../../infrastructure/database/dbService.js';
import { GetCachedScan } from '../scanner/scannerService.js';
import { GetCachedMarketData } from '../../../infrastructure/services/aggregatorService.js';
import { watchlistCache } from './watchlistCache.js';

const WATCHLIST_CACHE_TTL_MS = 30000;

export const GetWatchlist = async ({ user }) => {
  if (!user) {
    throw new UnauthorizedError('Otorisasi diperlukan.');
  }
  if (!user.id) {
    throw new UnauthorizedError('Otorisasi diperlukan.');
  }

  const cacheKey = `user:${user.id}`;
  const cached = watchlistCache.get(cacheKey);
  const now = Date.now();

  if (cached) {
    if (now - cached.timestamp < WATCHLIST_CACHE_TTL_MS) {
      return cached.data;
    }
  }

  const watchlist = await GetWatchlistByUser(user.id);
  const scan = GetCachedScan();
  const marketData = GetCachedMarketData();

  const enriched = watchlist.map((item) => {
    const coin = item.coin.toLowerCase();
    let bestOp = null;

    if (scan) {
      if (scan.matrix) {
        bestOp = scan.matrix.find((op) => {
          return op.coin === coin && op.isProfitable;
        });
        if (!bestOp) {
          bestOp = scan.matrix.find((op) => {
            return op.coin === coin;
          });
        }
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
  return enriched;
};
