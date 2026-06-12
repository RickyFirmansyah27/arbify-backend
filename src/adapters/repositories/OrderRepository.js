import * as QUERIES from '../../infrastructure/database/queries.js';
import { Order } from '../../core/entities/Order.js';

export class OrderRepository {
  constructor(client) {
    this.client = client;
  }

  mapToEntity(row) {
    if (!row) {
      return null;
    }
    const order = new Order({
      id: row.id,
      userId: row.user_id,
      amount: row.amount,
      currency: 'IDR',
      status: row.status,
      paymentMethod: 'DOKU',
      createdAt: row.created_at,
      completedAt: null,
    });
    order.username = row.username;
    order.tier = row.tier;
    return order;
  }

  async create({ orderId, userId, username, tier, amount, status, provider = 'midtrans' }) {
    const createdAt = new Date().toISOString();
    return await this.client.execute({
      sql: QUERIES.CREATE_ORDER,
      args: [orderId, userId, username, tier, amount, provider, status, createdAt],
    });
  }

  async getById(orderId) {
    const res = await this.client.execute({
      sql: QUERIES.GET_ORDER_BY_ID,
      args: [orderId],
    });
    return this.mapToEntity(res.rows[0]);
  }

  async updateStatus(orderId, status) {
    return await this.client.execute({
      sql: QUERIES.UPDATE_ORDER_STATUS,
      args: [status, orderId],
    });
  }

  async updateProvider(orderId, provider) {
    return await this.client.execute({
      sql: 'UPDATE payment_orders SET provider = ? WHERE id = ?',
      args: [provider, orderId],
    });
  }
}
