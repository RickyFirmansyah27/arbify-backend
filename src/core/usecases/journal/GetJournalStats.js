import { ForbiddenError } from '../../../shared/utils/customErrors.js';
import { GetTradeJournalStats } from '../../../infrastructure/database/dbService.js';

export const GetJournalStats = async ({ user }) => {
  if (user.role === 'FREE') {
    throw new ForbiddenError('Gagal mengambil statistik. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }
  if (user.role === 'STARTER') {
    throw new ForbiddenError('Gagal mengambil statistik. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }

  const stats = await GetTradeJournalStats(user.id);
  return stats;
};
