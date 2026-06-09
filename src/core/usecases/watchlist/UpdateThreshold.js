import { ValidationError, ForbiddenError, UnauthorizedError } from '../../../shared/utils/customErrors.js';
import { UpdateWatchlistThreshold } from '../../../infrastructure/database/dbService.js';
import { watchlistCache } from './watchlistCache.js';

export const UpdateThreshold = async ({ user, coin, threshold_score }) => {
  if (!user) {
    throw new UnauthorizedError('Otorisasi diperlukan.');
  }
  if (!user.id) {
    throw new UnauthorizedError('Otorisasi diperlukan.');
  }

  if (!coin) {
    throw new ValidationError('Nama koin tidak ditemukan.');
  }

  if (user.role === 'FREE' && user.username !== 'owner') {
    throw new ForbiddenError('Fitur alert score hanya tersedia untuk tier STARTER ke atas.');
  }

  await UpdateWatchlistThreshold(user.id, coin, threshold_score || null);

  watchlistCache.delete(`user:${user.id}`);
  return { success: true };
};
