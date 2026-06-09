import * as QUERIES from '../../infrastructure/database/queries.js';
import { TradeJournal } from '../../core/entities/TradeJournal.js';

export class JournalRepository {
  constructor(client) {
    this.client = client;
  }

  mapToEntity(row) {
    if (!row) {
      return null;
    }
    const entity = new TradeJournal({
      id: row.id,
      userId: row.user_id,
      pair: row.coin,
      buyExchange: row.buy_exchange,
      sellExchange: row.sell_exchange,
      amount: 0,
      buyPrice: 0,
      sellPrice: 0,
      fee: 0,
      netProfit: row.actual_profit_idr,
      notes: row.notes || '',
      createdAt: row.executed_at,
    });
    entity.capitalIdr = row.capital_idr;
    entity.executedAt = row.executed_at;
    return entity;
  }

  async add(userId, data) {
    const executedAt = data.executed_at || new Date().toISOString();
    return await this.client.execute({
      sql: QUERIES.INSERT_TRADE_JOURNAL,
      args: [
        userId,
        data.coin.toLowerCase(),
        data.buy_exchange,
        data.sell_exchange,
        Number(data.capital_idr),
        Number(data.actual_profit_idr),
        executedAt,
        data.notes ?? null,
      ],
    });
  }

  async getByUser(userId) {
    const res = await this.client.execute({
      sql: QUERIES.GET_TRADE_JOURNAL_BY_USER,
      args: [userId],
    });
    return res.rows.map((row) => this.mapToEntity(row));
  }

  async delete(id, userId) {
    return await this.client.execute({
      sql: QUERIES.DELETE_TRADE_JOURNAL,
      args: [id, userId],
    });
  }

  async getStats(userId) {
    const res = await this.client.execute({
      sql: QUERIES.GET_TRADE_JOURNAL_STATS,
      args: [userId, userId],
    });
    return res.rows[0] || { total_trades: 0, total_capital: 0, total_profit: 0, avg_profit: 0 };
  }
}
