import 'dotenv/config';
import crypto from 'crypto';
import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('MidtransService');

// ─── Environment & Config ─────────────────────────────────────────────────────

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[\r\n]/g, '');
};

// NODE_ENV=production → gunakan key & API Production (uang asli)
// NODE_ENV=development / tidak diset → gunakan key & API Sandbox (uji coba)
const isProduction = cleanEnvVar(process.env.NODE_ENV) === 'production';

const MIDTRANS_SERVER_KEY = isProduction
  ? cleanEnvVar(process.env.MIDTRANS_SERVER_KEY_PRODUCTION || process.env.MIDTRANS_SERVER_KEY)
  : cleanEnvVar(process.env.MIDTRANS_SERVER_KEY_SANDBOX || process.env.MIDTRANS_SERVER_KEY);

const MIDTRANS_CLIENT_KEY = isProduction
  ? cleanEnvVar(process.env.MIDTRANS_CLIENT_KEY_PRODUCTION || process.env.MIDTRANS_CLIENT_KEY)
  : cleanEnvVar(process.env.MIDTRANS_CLIENT_KEY_SANDBOX || process.env.MIDTRANS_CLIENT_KEY);

// Midtrans Snap API
const MIDTRANS_SNAP_BASE_URL = isProduction
  ? 'https://app.midtrans.com/snap/v1'
  : 'https://app.sandbox.midtrans.com/snap/v1';

// Midtrans Core API (untuk cek status)
export const MIDTRANS_API_BASE_URL = isProduction
  ? 'https://api.midtrans.com/v2'
  : 'https://api.sandbox.midtrans.com/v2';

// Nilai 'production' atau 'sandbox' — digunakan di response checkout agar frontend load SDK yang tepat
export const MIDTRANS_ENV = isProduction ? 'production' : 'sandbox';

log.info(`[Midtrans] Initialized | env=${MIDTRANS_ENV} | clientKey=${MIDTRANS_CLIENT_KEY?.substring(0, 20)}...`);

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Build Basic Auth header dari Midtrans server key.
 * Format: Basic base64(serverKey + ":")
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
 * Buat transaksi Midtrans Snap dan kembalikan snap_token.
 *
 * @param {object} opts
 * @param {string} opts.orderId       - Order ID unik (maks 50 karakter)
 * @param {number} opts.amount        - Jumlah dalam IDR (integer)
 * @param {string} opts.description   - Deskripsi item/layanan
 * @param {object} opts.customer      - { name, email }
 * @param {string} opts.frontendUrl   - URL frontend untuk callback sukses/batal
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
        name: description.substring(0, 50),
      },
    ],
    callbacks: {
      finish: `${frontendUrl}?payment=success&orderId=${orderId}&provider=midtrans`,
    },
    expiry: {
      unit: 'minutes',
      duration: 1440, // 24 jam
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
 * Verifikasi signature notifikasi pembayaran Midtrans.
 *
 * Formula: SHA512( order_id + status_code + gross_amount + server_key )
 *
 * @param {object} notification - Parsed JSON body dari webhook Midtrans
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
      log.warn(`[Midtrans Webhook] Signature mismatch | received=${signature_key?.substring(0, 20)}...`);
    }

    return isValid;
  } catch (err) {
    log.error(`[Midtrans Webhook] Signature verification error: ${err.message}`);
    return false;
  }
};

// ─── Parse Transaction Status ─────────────────────────────────────────────────

/**
 * Tentukan apakah notifikasi Midtrans merupakan pembayaran sukses.
 *
 * Sukses:
 *   - transaction_status === 'settlement'  (transfer, VA, dll.)
 *   - transaction_status === 'capture' AND fraud_status === 'accept'  (kartu kredit)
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

  return 'PENDING';
};
