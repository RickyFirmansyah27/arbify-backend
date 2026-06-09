import { ValidationError, ForbiddenError } from '../../../shared/utils/customErrors.js';
import { GetOrderById, UpdateOrderStatus } from '../../../service/dbService.js';
import { verifyMidtransWebhookSignature, parseMidtransTransactionStatus } from '../../../service/midtransService.js';
import { processSuccessfulPayment } from './paymentHelper.js';

export const ProcessMidtransNotification = async ({ notification }) => {
  const orderId = notification?.order_id;

  if (!orderId) {
    throw new ValidationError('Missing order_id');
  }

  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction) {
    const isValid = verifyMidtransWebhookSignature(notification);
    if (!isValid) {
      throw new ForbiddenError('Invalid signature');
    }
  }

  const order = await GetOrderById(orderId);
  if (!order) {
    return { success: true, message: 'Order not found — acknowledged' };
  }

  if (order.status === 'settled') {
    return { success: true, message: 'Already processed' };
  }

  const normalizedStatus = parseMidtransTransactionStatus(notification);

  if (normalizedStatus === 'SUCCESS') {
    await processSuccessfulPayment(order, orderId);
    return { success: true, message: 'Payment processed' };
  }

  if (normalizedStatus === 'FAILED') {
    await UpdateOrderStatus(orderId, 'failed');
    return { success: true, message: 'Payment failed acknowledged' };
  }

  if (normalizedStatus === 'EXPIRED') {
    await UpdateOrderStatus(orderId, 'expired');
    return { success: true, message: 'Payment expired acknowledged' };
  }

  return { success: true, message: 'Status acknowledged' };
};
