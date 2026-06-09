import 'dotenv/config';
import { DokuGateway, DOKU_BASE_URL } from '../adapters/gateways/DokuGateway.js';

export { DOKU_BASE_URL };

export const generateDokuSignature = (requestId, timestamp, path, body = null) => {
  return DokuGateway.generateSignature(requestId, timestamp, path, body);
};

export const verifyDokuWebhookSignature = (headers, rawBody, targetPath = '/api/payment/doku-notify') => {
  return DokuGateway.verifyWebhookSignature(headers, rawBody, targetPath);
};

export const createDokuCheckout = async (opts) => {
  return DokuGateway.createCheckout(opts);
};

