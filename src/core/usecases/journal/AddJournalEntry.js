import { ForbiddenError, ValidationError } from '../../../shared/utils/customErrors.js';
import { AddTradeJournalEntry } from '../../../infrastructure/database/dbService.js';

export const AddJournalEntry = async ({ user, body }) => {
  if (user.role === 'FREE') {
    throw new ForbiddenError('Gagal menambahkan jurnal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }
  if (user.role === 'STARTER') {
    throw new ForbiddenError('Gagal menambahkan jurnal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.');
  }

  if (!body.coin) {
    throw new ValidationError('Parameter tidak lengkap. Harap isi koin, bursa beli, bursa jual, modal, dan profit aktual.');
  }
  if (!body.buy_exchange) {
    throw new ValidationError('Parameter tidak lengkap. Harap isi koin, bursa beli, bursa jual, modal, dan profit aktual.');
  }
  if (!body.sell_exchange) {
    throw new ValidationError('Parameter tidak lengkap. Harap isi koin, bursa beli, bursa jual, modal, dan profit aktual.');
  }
  if (body.capital_idr === undefined) {
    throw new ValidationError('Parameter tidak lengkap. Harap isi koin, bursa beli, bursa jual, modal, dan profit aktual.');
  }
  if (body.actual_profit_idr === undefined) {
    throw new ValidationError('Parameter tidak lengkap. Harap isi koin, bursa beli, bursa jual, modal, dan profit aktual.');
  }

  await AddTradeJournalEntry(user.id, body);
  return { success: true };
};
