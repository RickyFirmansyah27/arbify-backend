import { ValidationError, UnauthorizedError } from '../../../shared/utils/customErrors.js';
import { DeleteWatchlistItem } from '../../../infrastructure/database/dbService.js';
import { watchlistCache } from './watchlistCache.js';

export const DeleteWatchlist = async ({ user, coin }) => {
  if (!user) {
    throw new UnauthorizedError('Otorisasi diperlukan.');
  }
  if (!user.id) {
    throw new UnauthorizedError('Otorisasi diperlukan.');
  }

  if (!coin) {
    throw new ValidationError('Nama koin tidak ditemukan.');
  }

  await DeleteWatchlistItem(user.id, coin);

  watchlistCache.delete(`user:${user.id}`);
  return { success: true };
};
