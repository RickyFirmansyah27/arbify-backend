import { BaseResponse } from '../helper/baseResponse.js';
import { GetWatchlist } from '../core/usecases/watchlist/GetWatchlist.js';
import { AddWatchlist } from '../core/usecases/watchlist/AddWatchlist.js';
import { DeleteWatchlist } from '../core/usecases/watchlist/DeleteWatchlist.js';
import { UpdateThreshold } from '../core/usecases/watchlist/UpdateThreshold.js';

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

export const WatchlistController = {
  getWatchlist: async (c) => {
    try {
      const user = c.get('user');
      const data = await GetWatchlist({ user });
      return BaseResponse(c, 'Watchlist retrieved successfully', 'success', data);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      return BaseResponse(c, 'Failed to retrieve watchlist', 'internalServerError');
    }
  },

  addWatchlist: async (c) => {
    try {
      const user = c.get('user');
      const { coin, threshold_score } = await c.req.json();
      await AddWatchlist({ user, coin, threshold_score });
      return BaseResponse(c, 'Koin berhasil ditambahkan ke watchlist.', 'success');
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      return BaseResponse(c, 'Gagal menambahkan koin ke watchlist.', 'internalServerError');
    }
  },

  deleteWatchlist: async (c) => {
    try {
      const user = c.get('user');
      const coin = c.req.param('coin');
      await DeleteWatchlist({ user, coin });
      return BaseResponse(c, 'Koin berhasil dihapus dari watchlist.', 'success');
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      return BaseResponse(c, 'Gagal menghapus koin dari watchlist.', 'internalServerError');
    }
  },

  updateThreshold: async (c) => {
    try {
      const user = c.get('user');
      const coin = c.req.param('coin');
      const { threshold_score } = await c.req.json();
      await UpdateThreshold({ user, coin, threshold_score });
      return BaseResponse(c, 'Threshold score berhasil diperbarui.', 'success');
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      return BaseResponse(c, 'Gagal memperbarui threshold score.', 'internalServerError');
    }
  },
};
