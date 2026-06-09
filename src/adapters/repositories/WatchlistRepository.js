import * as QUERIES from '../../infrastructure/database/queries.js';
import { Watchlist } from '../../core/entities/Watchlist.js';

export class WatchlistRepository {
  constructor(client) {
    this.client = client;
  }

  mapToEntity(row) {
    if (!row) {
      return null;
    }
    return new Watchlist({
      id: row.id,
      userId: row.user_id,
      pair: row.coin,
      minSpreadPercentage: row.threshold_score,
      isActive: true,
      createdAt: row.created_at,
    });
  }

  async add(userId, coin, thresholdScore = null) {
    const createdAt = new Date().toISOString();
    return await this.client.execute({
      sql: QUERIES.INSERT_WATCHLIST,
      args: [userId, coin.toLowerCase(), thresholdScore, createdAt],
    });
  }

  async getByUser(userId) {
    const res = await this.client.execute({
      sql: QUERIES.GET_WATCHLIST_BY_USER,
      args: [userId],
    });
    return res.rows.map((row) => this.mapToEntity(row));
  }

  async delete(userId, coin) {
    return await this.client.execute({
      sql: QUERIES.DELETE_WATCHLIST_ITEM,
      args: [userId, coin.toLowerCase()],
    });
  }

  async updateThreshold(userId, coin, threshold) {
    return await this.client.execute({
      sql: QUERIES.UPDATE_WATCHLIST_THRESHOLD,
      args: [threshold, userId, coin.toLowerCase()],
    });
  }
}
