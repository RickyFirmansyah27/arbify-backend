import 'dotenv/config';
import { MidtransGateway, MIDTRANS_ENV, MIDTRANS_API_BASE_URL } from '../adapters/gateways/MidtransGateway.js';

export { MIDTRANS_ENV, MIDTRANS_API_BASE_URL };

export const createMidtransTransaction = async (opts) => {
  return MidtransGateway.createTransaction(opts);
};

export const verifyMidtransWebhookSignature = (notification) => {
  return MidtransGateway.verifyWebhookSignature(notification);
};

export const parseMidtransTransactionStatus = (notification) => {
  return MidtransGateway.parseTransactionStatus(notification);
};

