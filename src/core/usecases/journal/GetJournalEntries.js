import { ForbiddenError } from '../../../shared/utils/customErrors.js';
import { GetTradeJournalEntries } from '../../../infrastructure/database/dbService.js';

export const GetJournalEntries = async ({ user }) => {
  if (user.role === 'FREE') {
    throw new ForbiddenError('Gagal mengambil data jurnal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }
  if (user.role === 'STARTER') {
    throw new ForbiddenError('Gagal mengambil data jurnal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }

  const entries = await GetTradeJournalEntries(user.id);
  return entries;
};
