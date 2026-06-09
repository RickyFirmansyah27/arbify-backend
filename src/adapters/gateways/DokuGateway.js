import 'dotenv/config';
import crypto from 'crypto';
import { Logger } from '../../infrastructure/logger/index.js';

const log = Logger.with('DokuGateway');

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') {
    return '';
  }
  return val.trim().replace(/[\r\n]/g, '');
};

const isProduction = cleanEnvVar(process.env.NODE_ENV) === 'production';
const DOKU_IS_SANDBOX = !isProduction;

const DOKU_CLIENT_ID = isProduction
  ? cleanEnvVar(process.env.DOKU_CLIENT_ID_PRODUCTION || process.env.DOKU_CLIENT_ID)
  : cleanEnvVar(process.env.DOKU_CLIENT_ID_SANDBOX || process.env.DOKU_CLIENT_ID);

const DOKU_SECRET_KEY = isProduction
  ? cleanEnvVar(process.env.DOKU_SECRET_KEY_PRODUCTION || process.env.DOKU_SECRET_KEY)
  : cleanEnvVar(process.env.DOKU_SECRET_KEY_SANDBOX || process.env.DOKU_SECRET_KEY);

export const DOKU_BASE_URL = DOKU_IS_SANDBOX
  ? 'https://api-sandbox.doku.com'
  : 'https://api.doku.com';

const FRONTEND_URL = isProduction
  ? cleanEnvVar(process.env.FRONTEND_URL_PROD || process.env.FRONTEND_URL)
  : cleanEnvVar(process.env.FRONTEND_URL_DEV || process.env.FRONTEND_URL || 'http://localhost:5173');

const CHECKOUT_PATH = '/checkout/v1/payment';

export class DokuGateway {
  static getBaseUrl() {
    return DOKU_BASE_URL;
  }

  static generateSignature(requestId, timestamp, path, body = null) {
    let rawSignature = `Client-Id:${DOKU_CLIENT_ID}\n`;
    rawSignature += `Request-Id:${requestId}\n`;
    rawSignature += `Request-Timestamp:${timestamp}\n`;
    rawSignature += `Request-Target:${path}`;

    if (body !== null) {
      const bodyStr = JSON.stringify(body);
      const digest = crypto.createHash('sha256').update(bodyStr).digest('base64');
      rawSignature += `\nDigest:${digest}`;
    }

    const hmac = crypto
      .createHmac('sha256', DOKU_SECRET_KEY)
      .update(rawSignature)
      .digest('base64');

    return `HMACSHA256=${hmac}`;
  }

  static verifyWebhookSignature(headers, rawBody, targetPath = '/api/payment/doku-notify') {
    try {
      const clientId = headers['client-id'] || headers['Client-Id'];
      const requestId = headers['request-id'] || headers['Request-Id'];
      const timestamp = headers['request-timestamp'] || headers['Request-Timestamp'];
      const signature = (headers['signature'] || headers['Signature'] || '').trim();

      if (!clientId || !requestId || !timestamp || !signature) {
        log.warn('[DOKU Webhook] Missing required security headers');
        return false;
      }

      const digest = crypto.createHash('sha256').update(rawBody).digest('base64');

      let rawSignature = `Client-Id:${clientId}\n`;
      rawSignature += `Request-Id:${requestId}\n`;
      rawSignature += `Request-Timestamp:${timestamp}\n`;
      rawSignature += `Request-Target:${targetPath}\n`;
      rawSignature += `Digest:${digest}`;

      const expectedHmac = crypto
        .createHmac('sha256', DOKU_SECRET_KEY)
        .update(rawSignature)
        .digest('base64');

      const expectedSignature = `HMACSHA256=${expectedHmac}`;

      const sigBuf = Buffer.from(signature);
      const expBuf = Buffer.from(expectedSignature);

      if (sigBuf.length !== expBuf.length) {
        log.warn(`[DOKU Webhook] Signature length mismatch — Received: ${sigBuf.length}, Expected: ${expBuf.length}`);
        return false;
      }

      return crypto.timingSafeEqual(sigBuf, expBuf);
    } catch (err) {
      log.error(`[DOKU Webhook] Signature verification error: ${err.message}`);
      return false;
    }
  }

  static async createCheckout({
    invoiceNumber,
    amount,
    description,
    customer,
    paymentDueMin = 1440,
  }) {
    if (!DOKU_CLIENT_ID || !DOKU_SECRET_KEY) {
      throw new Error('DOKU credentials (DOKU_CLIENT_ID, DOKU_SECRET_KEY) are not configured.');
    }

    const requestId = crypto.randomUUID();
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

    const body = {
      order: {
        amount: amount,
        invoice_number: invoiceNumber,
        currency: 'IDR',
        callback_url: `${FRONTEND_URL}?payment=success&orderId=${invoiceNumber}`,
        callback_url_cancel: `${FRONTEND_URL}?payment=cancelled&orderId=${invoiceNumber}`,
        auto_redirect: true,
      },
      payment: {
        payment_due_date: paymentDueMin,
      },
      customer: {
        name: customer.name || 'Arbify User',
        email: customer.email || 'user@arbify.id',
      },
      additional_info: {
        item_details: [
          {
            name: description,
            price: amount,
            quantity: 1,
          },
        ],
      },
    };

    const signature = this.generateSignature(requestId, timestamp, CHECKOUT_PATH, body);
    const url = `${DOKU_BASE_URL}${CHECKOUT_PATH}`;

    log.info(`[DOKU] Headers | Client-Id="${DOKU_CLIENT_ID}" (length: ${DOKU_CLIENT_ID.length}) | Secret-Key-Length=${DOKU_SECRET_KEY.length} | Signature="${signature}"`);
    log.info(`[DOKU] Creating checkout | invoiceNumber=${invoiceNumber} | amount=Rp${amount} | env=${DOKU_IS_SANDBOX ? 'sandbox' : 'production'}`);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Client-Id': DOKU_CLIENT_ID,
        'Request-Id': requestId,
        'Request-Timestamp': timestamp,
        'Signature': signature,
      },
      body: JSON.stringify(body),
    });

    const json = /** @type {any} */ (await response.json());

    if (!response.ok) {
      const errMsg = json?.error?.message || json?.message || `HTTP ${response.status}`;
      log.error(`[DOKU] Checkout creation failed: ${errMsg}`);
      throw new Error(`DOKU checkout error: ${errMsg}`);
    }

    const paymentUrl = json?.response?.payment?.url;
    if (!paymentUrl) {
      log.error(`[DOKU] Unexpected response — missing payment.url: ${JSON.stringify(json)}`);
      throw new Error('DOKU returned no payment URL. Check credentials and request format.');
    }

    log.info(`[DOKU] Checkout created successfully | URL: ${paymentUrl}`);

    return {
      payment_url: paymentUrl,
      invoice_number: invoiceNumber,
      request_id: requestId,
      env: DOKU_IS_SANDBOX ? 'sandbox' : 'production',
    };
  }
}
