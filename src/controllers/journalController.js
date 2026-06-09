import { AddTradeJournalEntry, GetTradeJournalEntries, DeleteTradeJournalEntry, GetTradeJournalStats } from '../service/dbService.js';
import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('JournalController');

export const JournalController = {
  addEntry: async (c) => {
    try {
      const user = c.get('user');
      if (user.role === 'FREE' || user.role === 'STARTER') {
        return BaseResponse(c, 'Gagal menambahkan jurnal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.', 'forbidden');
      }

      const body = await c.req.json();
      if (!body.coin || !body.buy_exchange || !body.sell_exchange || body.capital_idr === undefined || body.actual_profit_idr === undefined) {
        return BaseResponse(c, 'Parameter tidak lengkap. Harap isi koin, bursa beli, bursa jual, modal, dan profit aktual.', 'badRequest');
      }

      await AddTradeJournalEntry(user.id, body);
      return BaseResponse(c, 'Jurnal transaksi berhasil ditambahkan.', 'success');
    } catch (err) {
      log.error(`Failed to add journal entry: ${err.message}`);
      return BaseResponse(c, `Gagal menambahkan jurnal: ${err.message}`, 'internalServerError');
    }
  },

  getEntries: async (c) => {
    try {
      const user = c.get('user');
      if (user.role === 'FREE' || user.role === 'STARTER') {
        return BaseResponse(c, 'Gagal mengambil data jurnal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.', 'forbidden');
      }

      const entries = await GetTradeJournalEntries(user.id);
      return BaseResponse(c, 'Berhasil mengambil daftar jurnal transaksi.', 'success', entries);
    } catch (err) {
      log.error(`Failed to retrieve journal entries: ${err.message}`);
      return BaseResponse(c, `Gagal mengambil jurnal: ${err.message}`, 'internalServerError');
    }
  },

  deleteEntry: async (c) => {
    try {
      const user = c.get('user');
      if (user.role === 'FREE' || user.role === 'STARTER') {
        return BaseResponse(c, 'Gagal menghapus jurnal. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.', 'forbidden');
      }

      const id = c.req.param('id');
      if (!id) {
        return BaseResponse(c, 'ID jurnal tidak boleh kosong.', 'badRequest');
      }

      const result = await DeleteTradeJournalEntry(id, user.id);
      if (result.rowsAffected === 0) {
        return BaseResponse(c, 'Jurnal tidak ditemukan atau Anda tidak memiliki akses.', 'notFound');
      }

      return BaseResponse(c, 'Jurnal transaksi berhasil dihapus.', 'success');
    } catch (err) {
      log.error(`Failed to delete journal entry: ${err.message}`);
      return BaseResponse(c, `Gagal menghapus jurnal: ${err.message}`, 'internalServerError');
    }
  },

  getStats: async (c) => {
    try {
      const user = c.get('user');
      if (user.role === 'FREE' || user.role === 'STARTER') {
        return BaseResponse(c, 'Gagal mengambil statistik. Fitur ini hanya tersedia untuk pengguna tier PRO ke atas.', 'forbidden');
      }

      const stats = await GetTradeJournalStats(user.id);
      return BaseResponse(c, 'Berhasil mengambil statistik jurnal transaksi.', 'success', stats);
    } catch (err) {
      log.error(`Failed to retrieve journal stats: ${err.message}`);
      return BaseResponse(c, `Gagal mengambil statistik: ${err.message}`, 'internalServerError');
    }
  }
};
