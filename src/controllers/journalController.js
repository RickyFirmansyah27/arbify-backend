import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../infrastructure/logger/index.js';
import { AddJournalEntry } from '../core/usecases/journal/AddJournalEntry.js';
import { GetJournalEntries } from '../core/usecases/journal/GetJournalEntries.js';
import { DeleteJournalEntry } from '../core/usecases/journal/DeleteJournalEntry.js';
import { GetJournalStats } from '../core/usecases/journal/GetJournalStats.js';

const log = Logger.with('JournalController');

const handleUseCaseError = (c, err) => {
  if (err.statusCode === 400) {
    return BaseResponse(c, err.message, 'badRequest');
  }
  if (err.statusCode === 401) {
    return BaseResponse(c, err.message, 'unauthorized');
  }
  if (err.statusCode === 403) {
    return BaseResponse(c, err.message, 'forbidden');
  }
  if (err.statusCode === 404) {
    return BaseResponse(c, err.message, 'notFound');
  }
  return BaseResponse(c, err.message, 'internalServerError');
};

export const JournalController = {
  addEntry: async (c) => {
    try {
      const user = c.get('user');
      const body = await c.req.json();
      await AddJournalEntry({ user, body });
      return BaseResponse(c, 'Jurnal transaksi berhasil ditambahkan.', 'success');
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Failed to add journal entry: ${err.message}`);
      return BaseResponse(c, `Gagal menambahkan jurnal: ${err.message}`, 'internalServerError');
    }
  },

  getEntries: async (c) => {
    try {
      const user = c.get('user');
      const entries = await GetJournalEntries({ user });
      return BaseResponse(c, 'Berhasil mengambil daftar jurnal transaksi.', 'success', entries);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Failed to retrieve journal entries: ${err.message}`);
      return BaseResponse(c, `Gagal mengambil jurnal: ${err.message}`, 'internalServerError');
    }
  },

  deleteEntry: async (c) => {
    try {
      const user = c.get('user');
      const id = c.req.param('id');
      await DeleteJournalEntry({ user, id });
      return BaseResponse(c, 'Jurnal transaksi berhasil dihapus.', 'success');
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Failed to delete journal entry: ${err.message}`);
      return BaseResponse(c, `Gagal menghapus jurnal: ${err.message}`, 'internalServerError');
    }
  },

  getStats: async (c) => {
    try {
      const user = c.get('user');
      const stats = await GetJournalStats({ user });
      return BaseResponse(c, 'Berhasil mengambil statistik jurnal transaksi.', 'success', stats);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Failed to retrieve journal stats: ${err.message}`);
      return BaseResponse(c, `Gagal mengambil statistik: ${err.message}`, 'internalServerError');
    }
  },
};
