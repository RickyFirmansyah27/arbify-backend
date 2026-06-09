import { BaseResponse } from '../../shared/utils/baseResponse.js';
import { AddJournalEntry } from '../../core/usecases/journal/AddJournalEntry.js';
import { GetJournalEntries } from '../../core/usecases/journal/GetJournalEntries.js';
import { DeleteJournalEntry } from '../../core/usecases/journal/DeleteJournalEntry.js';
import { GetJournalStats } from '../../core/usecases/journal/GetJournalStats.js';

export const JournalController = {
  addEntry: async (c) => {
    const user = c.get('user');
    const body = await c.req.json();
    await AddJournalEntry({ user, body });
    return BaseResponse(c, null, 'Jurnal transaksi berhasil ditambahkan.');
  },

  getEntries: async (c) => {
    const user = c.get('user');
    const entries = await GetJournalEntries({ user });
    return BaseResponse(c, entries, 'Berhasil mengambil daftar jurnal transaksi.');
  },

  deleteEntry: async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    await DeleteJournalEntry({ user, id });
    return BaseResponse(c, null, 'Jurnal transaksi berhasil dihapus.');
  },

  getStats: async (c) => {
    const user = c.get('user');
    const stats = await GetJournalStats({ user });
    return BaseResponse(c, stats, 'Berhasil mengambil statistik jurnal transaksi.');
  },
};
