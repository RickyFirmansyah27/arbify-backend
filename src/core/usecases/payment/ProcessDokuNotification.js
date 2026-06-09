import { ValidationError, ForbiddenError } from '../../../shared/utils/customErrors.js';
import { GetOrderById, UpdateOrderStatus } from '../../../infrastructure/database/dbService.js';
import { DokuGateway } from '../../../adapters/gateways/DokuGateway.js';
import { processSuccessfulPayment } from './paymentHelper.js';

export const ProcessDokuNotification = async ({ headers, rawBody, path }) => {
  const isProduction = process.env.NODE_ENV === 'production';
  let isValid = true;

  if (isProduction) {
    isValid = DokuGateway.verifyWebhookSignature(headers, rawBody, path);
  }

  if (!isValid) {
    throw new ForbiddenError('Invalid signature');
  }

  let notification;
  try {
    notification = JSON.parse(rawBody);
  } catch {
    throw new ValidationError('Invalid JSON');
  }

  const orderId = notification?.order?.invoice_number;
  const transactionStatus = notification?.transaction?.status;

  if (!orderId) {
    throw new ValidationError('Missing order ID');
  }

  const order = await GetOrderById(orderId);
  if (!order) {
    return { success: true, message: 'Order not found — acknowledged' };
  }

  if (order.status === 'settled') {
    return { success: true, message: 'Already processed' };
  }

  if (transactionStatus === 'SUCCESS') {
    await processSuccessfulPayment(order, orderId);
    return { success: true, message: 'Payment processed' };
  }

  if (transactionStatus === 'FAILED') {
    await UpdateOrderStatus(orderId, transactionStatus.toLowerCase());
    return { success: true, message: `Payment ${transactionStatus.toLowerCase()} acknowledged` };
  }

  if (transactionStatus === 'EXPIRED') {
    await UpdateOrderStatus(orderId, transactionStatus.toLowerCase());
    return { success: true, message: `Payment ${transactionStatus.toLowerCase()} acknowledged` };
  }

  return { success: true, message: 'Status acknowledged' };
};
