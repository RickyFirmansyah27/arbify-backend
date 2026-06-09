import { ValidationError, NotFoundError } from '../../../shared/utils/customErrors.js';
import { GetOrderById } from '../../../infrastructure/database/dbService.js';

export const GetPaymentStatus = async ({ user, orderId }) => {
  if (!orderId) {
    throw new ValidationError('Order ID wajib diisi.');
  }

  const order = await GetOrderById(orderId);

  if (!order) {
    throw new NotFoundError('Order tidak ditemukan.');
  }
  if (order.user_id !== user.id) {
    throw new NotFoundError('Order tidak ditemukan.');
  }

  return {
    orderId: order.order_id,
    tier: order.tier,
    amount: order.amount,
    status: order.status,
    createdAt: order.created_at,
  };
};
