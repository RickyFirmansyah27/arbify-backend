import { BaseResponse } from '../../shared/utils/baseResponse.js';
import { GetWatchlist } from '../../core/usecases/watchlist/GetWatchlist.js';
import { AddWatchlist } from '../../core/usecases/watchlist/AddWatchlist.js';
import { DeleteWatchlist } from '../../core/usecases/watchlist/DeleteWatchlist.js';
import { UpdateThreshold } from '../../core/usecases/watchlist/UpdateThreshold.js';

export const WatchlistController = {
  getWatchlist: async (c) => {
    const user = c.get('user');
    const data = await GetWatchlist({ user });
    return BaseResponse(c, data, 'Watchlist retrieved successfully');
  },

  addWatchlist: async (c) => {
    const user = c.get('user');
    const { coin, threshold_score } = await c.req.json();
    await AddWatchlist({ user, coin, threshold_score });
    return BaseResponse(c, null, 'Koin berhasil ditambahkan ke watchlist.');
  },

  deleteWatchlist: async (c) => {
    const user = c.get('user');
    const coin = c.req.param('coin');
    await DeleteWatchlist({ user, coin });
    return BaseResponse(c, null, 'Koin berhasil dihapus dari watchlist.');
  },

  updateThreshold: async (c) => {
    const user = c.get('user');
    const coin = c.req.param('coin');
    const { threshold_score } = await c.req.json();
    await UpdateThreshold({ user, coin, threshold_score });
    return BaseResponse(c, null, 'Threshold score berhasil diperbarui.');
  },
};
