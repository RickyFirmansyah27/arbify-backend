import { ForbiddenError, ValidationError, NotFoundError } from '../../../shared/utils/customErrors.js';
import { DeleteTradeJournalEntry } from '../../../infrastructure/database/dbService.js';

export const DeleteJournalEntry = async ({ user, id }) => {
  if (user.role === 'FREE') {
    throw new ForbiddenError('Gagal menghapus jurnal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }
  if (user.role === 'STARTER') {
    throw new ForbiddenError('Gagal menghapus jurnal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }

  if (!id) {
    throw new ValidationError('ID jurnal tidak boleh kosong.');
  }

  const result = await DeleteTradeJournalEntry(id, user.id);
  if (result.rowsAffected === 0) {
    throw new NotFoundError('Jurnal tidak ditemukan atau Anda tidak memiliki akses.');
  }

  return { success: true };
};
