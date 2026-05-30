import 'dotenv/config';
import crypto from 'crypto';
import { Logger } from '../helper/logger.js';

const log = Logger.with('MidtransService');

// ─── Environment & Config ─────────────────────────────────────────────────────

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[\r\n]/g, '');
};

// MIDTRANS_ENV override takes priority over NODE_ENV.
// Set MIDTRANS_ENV=sandbox to use sandbox keys even when NODE_ENV=production.
// Set MIDTRANS_ENV=production for live payments.
// If MIDTRANS_ENV is not set, falls back to NODE_ENV.
const midtransEnvOverride = cleanEnvVar(process.env.MIDTRANS_ENV);
const isProduction = midtransEnvOverride
  ? midtransEnvOverride === 'production'
  : cleanEnvVar(process.env.NODE_ENV) === 'production';

const MIDTRANS_SERVER_KEY = isProduction
  ? cleanEnvVar(process.env.MIDTRANS_SERVER_KEY_PRODUCTION || process.env.MIDTRANS_SERVER_KEY)
  : cleanEnvVar(process.env.MIDTRANS_SERVER_KEY_SANDBOX || process.env.MIDTRANS_SERVER_KEY);

const MIDTRANS_CLIENT_KEY = isProduction
  ? cleanEnvVar(process.env.MIDTRANS_CLIENT_KEY_PRODUCTION || process.env.MIDTRANS_CLIENT_KEY)
  : cleanEnvVar(process.env.MIDTRANS_CLIENT_KEY_SANDBOX || process.env.MIDTRANS_CLIENT_KEY);

// Midtrans Snap API base URL (different from Core API)
export const MIDTRANS_SNAP_BASE_URL = isProduction
  ? 'https://app.midtrans.com/snap/v1'
  : 'https://app.sandbox.midtrans.com/snap/v1';

// Midtrans Notification API (Core API — for status check)
export const MIDTRANS_API_BASE_URL = isProduction
  ? 'https://api.midtrans.com/v2'
  : 'https://api.sandbox.midtrans.com/v2';

export const MIDTRANS_ENV = isProduction ? 'production' : 'sandbox';
export const MIDTRANS_CLIENT_KEY_EXPORT = MIDTRANS_CLIENT_KEY;

log.info(`[Midtrans] Initialized | env=${MIDTRANS_ENV} | source=${midtransEnvOverride ? 'MIDTRANS_ENV override' : 'NODE_ENV fallback'} | clientKey=${MIDTRANS_CLIENT_KEY?.substring(0, 20)}...`);

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Build Basic Auth header from Midtrans server key.
 * Midtrans uses: Basic base64(serverKey + ":")
 */
const buildAuthHeader = () => {
  if (!MIDTRANS_SERVER_KEY) {
    throw new Error('MIDTRANS_SERVER_KEY tidak dikonfigurasi di environment variables.');
  }
  const encoded = Buffer.from(`${MIDTRANS_SERVER_KEY}:`).toString('base64');
  return `Basic ${encoded}`;
};

// ─── Create Snap Transaction ──────────────────────────────────────────────────

/**
 * Create a Midtrans Snap transaction and return a snap_token.
 *
 * @param {object} opts
 * @param {string} opts.orderId       - Unique order ID (max 50 chars)
 * @param {number} opts.amount        - Gross amount in IDR (integer)
 * @param {string} opts.description   - Item/service description
 * @param {object} opts.customer      - { name, email }
 * @param {string} opts.frontendUrl   - Base URL for success/cancel callbacks
 * @returns {Promise<{ snap_token: string, redirect_url: string }>}
 */
export const createMidtransTransaction = async ({
  orderId,
  amount,
  description,
  customer,
  frontendUrl,
}) => {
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
        name: description.substring(0, 50), // Midtrans limits name to 50 chars
      },
    ],
    callbacks: {
      finish: `${frontendUrl}?payment=success&orderId=${orderId}&provider=midtrans`,
    },
    expiry: {
      unit: 'minutes',
      duration: 1440, // 24 hours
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
};

// ─── Verify Webhook Signature ─────────────────────────────────────────────────

/**
 * Verify Midtrans payment notification signature.
 *
 * Midtrans signature formula:
 *   SHA512( order_id + status_code + gross_amount + server_key )
 *
 * @param {object} notification - Parsed JSON body from Midtrans webhook
 * @returns {boolean}
 */
export const verifyMidtransWebhookSignature = (notification) => {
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

    const isValid = signature_key === expectedSignature;
    if (!isValid) {
      log.warn(`[Midtrans Webhook] Signature mismatch | received=${signature_key?.substring(0, 20)}... | expected=${expectedSignature?.substring(0, 20)}...`);
    }

    return isValid;
  } catch (err) {
    log.error(`[Midtrans Webhook] Signature verification error: ${err.message}`);
    return false;
  }
};

// ─── Parse Transaction Status ─────────────────────────────────────────────────

/**
 * Determine if a Midtrans notification represents a successful payment.
 *
 * Success cases:
 *   - transaction_status === 'settlement'  (transfer, VA, etc.)
 *   - transaction_status === 'capture' AND fraud_status === 'accept'  (card payments)
 *
 * @param {object} notification
 * @returns {'SUCCESS' | 'PENDING' | 'FAILED' | 'EXPIRED'}
 */
export const parseMidtransTransactionStatus = (notification) => {
  const { transaction_status, fraud_status } = notification;

  if (transaction_status === 'settlement') return 'SUCCESS';
  if (transaction_status === 'capture' && fraud_status === 'accept') return 'SUCCESS';
  if (transaction_status === 'capture' && fraud_status === 'challenge') return 'PENDING';
  if (transaction_status === 'pending') return 'PENDING';
  if (transaction_status === 'deny') return 'FAILED';
  if (transaction_status === 'cancel') return 'FAILED';
  if (transaction_status === 'expire') return 'EXPIRED';
  if (transaction_status === 'failure') return 'FAILED';

  return 'PENDING'; // default: safe fallback
};
