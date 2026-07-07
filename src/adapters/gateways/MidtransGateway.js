import 'dotenv/config';
import crypto from 'crypto';
import { Logger } from '../../infrastructure/logger/index.js';

const log = Logger.with('MidtransGateway');

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') {
    return '';
  }
  return val.trim().replace(/[\r\n]/g, '');
};

const isProduction = cleanEnvVar(process.env.NODE_ENV) === 'production';

const MIDTRANS_SERVER_KEY = isProduction
  ? cleanEnvVar(process.env.MIDTRANS_SERVER_KEY_PRODUCTION || process.env.MIDTRANS_SERVER_KEY)
  : cleanEnvVar(process.env.MIDTRANS_SERVER_KEY_SANDBOX || process.env.MIDTRANS_SERVER_KEY);

const MIDTRANS_CLIENT_KEY = isProduction
  ? cleanEnvVar(process.env.MIDTRANS_CLIENT_KEY_PRODUCTION || process.env.MIDTRANS_CLIENT_KEY)
  : cleanEnvVar(process.env.MIDTRANS_CLIENT_KEY_SANDBOX || process.env.MIDTRANS_CLIENT_KEY);

const MIDTRANS_SNAP_BASE_URL = isProduction
  ? 'https://app.midtrans.com/snap/v1'
  : 'https://app.sandbox.midtrans.com/snap/v1';

export const MIDTRANS_API_BASE_URL = isProduction
  ? 'https://api.midtrans.com/v2'
  : 'https://api.sandbox.midtrans.com/v2';

export const MIDTRANS_ENV = isProduction ? 'production' : 'sandbox';

const buildAuthHeader = () => {
  if (!MIDTRANS_SERVER_KEY) {
    throw new Error('MIDTRANS_SERVER_KEY tidak dikonfigurasi di environment variables.');
  }
  const encoded = Buffer.from(`${MIDTRANS_SERVER_KEY}:`).toString('base64');
  return `Basic ${encoded}`;
};

export class MidtransGateway {
  static getEnv() {
    return MIDTRANS_ENV;
  }

  static getClientKey() {
    return MIDTRANS_CLIENT_KEY;
  }

  static getApiBaseUrl() {
    return MIDTRANS_API_BASE_URL;
  }

  static async createTransaction({
    orderId,
    amount,
    description,
    customer,
    frontendUrl,
  }) {
    if (!MIDTRANS_SERVER_KEY) {
      throw new Error('MIDTRANS_SERVER_KEY tidak dikonfigurasi di environment variables.');
    }

    const url = `${MIDTRANS_SNAP_BASE_URL}/transactions`;

    const body = {
      transaction_details: {
        order_id: orderId,
        gross_amount: amount,
      },
      customer_details: {
        first_name: customer.name || 'Arbify User',
        email: customer.email || 'user@arbify.id',
      },
      item_details: [
        {
          id: orderId,
          price: amount,
          quantity: 1,
          name: description.substring(0, 50),
        },
      ],
      callbacks: {
        finish: `${frontendUrl}?payment=success&orderId=${orderId}&provider=midtrans`,
      },
      expiry: {
        unit: 'minutes',
        duration: 1440,
      },
    };

    log.info(`[Midtrans] Creating transaction | orderId=${orderId} | amount=Rp${amount} | env=${MIDTRANS_ENV}`);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': buildAuthHeader(),
      },
      body: JSON.stringify(body),
    });

    const json = /** @type {any} */ (await response.json());

    if (!response.ok) {
      const errMsg = Array.isArray(json?.error_messages)
        ? json.error_messages.join(', ')
        : (json?.message || `HTTP ${response.status}`);
      log.error(`[Midtrans] Transaction creation failed: ${errMsg}`);
      throw new Error(`Midtrans error: ${errMsg}`);
    }

    if (!json?.token) {
      log.error(`[Midtrans] Unexpected response — missing token: ${JSON.stringify(json)}`);
      throw new Error('Midtrans tidak mengembalikan snap_token. Periksa credentials dan format request.');
    }

    log.info(`[Midtrans] Transaction created | snap_token=${json.token?.substring(0, 20)}... | redirect=${json.redirect_url}`);

    return {
      snap_token: json.token,
      redirect_url: json.redirect_url,
    };
  }

  static verifyWebhookSignature(notification) {
    try {
      const { order_id, status_code, gross_amount, signature_key } = notification;

      if (!order_id || !status_code || !gross_amount || !signature_key) {
        log.warn('[Midtrans Webhook] Missing required fields for signature verification');
        return false;
      }

      const rawSignature = `${order_id}${status_code}${gross_amount}${MIDTRANS_SERVER_KEY}`;
      const expectedSignature = crypto
        .createHash('sha512')
        .update(rawSignature)
        .digest('hex');

      const sigBuf = Buffer.from(String(signature_key), 'utf-8');
      const expectedBuf = Buffer.from(expectedSignature, 'utf-8');

      const isValid = sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
      if (!isValid) {
        log.warn(`[Midtrans Webhook] Signature mismatch | received=${signature_key?.substring(0, 20)}...`);
      }

      return isValid;
    } catch (err) {
      log.error(`[Midtrans Webhook] Signature verification error: ${err.message}`);
      return false;
    }
  }

  static parseTransactionStatus(notification) {
    const { transaction_status, fraud_status } = notification;

    if (transaction_status === 'settlement') {
      return 'SUCCESS';
    }
    if (transaction_status === 'capture' && fraud_status === 'accept') {
      return 'SUCCESS';
    }
    if (transaction_status === 'capture' && fraud_status === 'challenge') {
      return 'PENDING';
    }
    if (transaction_status === 'pending') {
      return 'PENDING';
    }
    if (transaction_status === 'deny') {
      return 'FAILED';
    }
    if (transaction_status === 'cancel') {
      return 'FAILED';
    }
    if (transaction_status === 'expire') {
      return 'EXPIRED';
    }
    if (transaction_status === 'failure') {
      return 'FAILED';
    }

    return 'PENDING';
  }
}
