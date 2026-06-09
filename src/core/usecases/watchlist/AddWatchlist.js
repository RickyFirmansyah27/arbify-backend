import { ValidationError, ForbiddenError, UnauthorizedError } from '../../../shared/utils/customErrors.js';
import { GetWatchlistByUser, AddWatchlistItem } from '../../../infrastructure/database/dbService.js';
import { watchlistCache } from './watchlistCache.js';

export const AddWatchlist = async ({ user, coin, threshold_score }) => {
  if (!user) {
    throw new UnauthorizedError('Otorisasi diperlukan.');
  }
  if (!user.id) {
    throw new UnauthorizedError('Otorisasi diperlukan.');
  }

  if (!coin) {
    throw new ValidationError('Nama koin wajib diisi.');
  }

  const currentWatchlist = await GetWatchlistByUser(user.id);
  const coinCount = currentWatchlist.length;
  let limit = 999999;

  if (user.role === 'FREE') {
    limit = 3;
  }
  if (user.role === 'STARTER') {
    limit = 10;
  }

  if (user.username === 'owner') {
    limit = 999999;
  }

  if (coinCount >= limit) {
    throw new ForbiddenError(`Batas kuota watchlist tercapai (${limit} koin untuk tier ${user.role}). Silakan upgrade untuk menambah lebih banyak!`);
  }

  const duplicate = currentWatchlist.some((item) => {
    return item.coin.toLowerCase() === coin.toLowerCase();
  });
  if (duplicate) {
    throw new ValidationError('Koin ini sudah ada di watchlist Anda.');
  }

  const threshold = (user.role === 'FREE' && user.username !== 'owner') ? null : (threshold_score || null);

  await AddWatchlistItem(user.id, coin, threshold);

  watchlistCache.delete(`user:${user.id}`);
  return { success: true };
};
