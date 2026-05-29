import 'dotenv/config';
import crypto from 'crypto';
import { Logger } from '../helper/logger.js';

const log = Logger.with('DokuService');

// ─── DOKU Configuration ───────────────────────────────────────────────────────

const cleanEnvVar = (val) => {
  if (typeof val !== 'string') return '';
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

const BACKEND_URL = isProduction
  ? cleanEnvVar(process.env.BACKEND_URL_PROD || process.env.BACKEND_URL)
  : cleanEnvVar(process.env.BACKEND_URL_DEV || process.env.BACKEND_URL || 'http://localhost:8080');

const FRONTEND_URL = isProduction
  ? cleanEnvVar(process.env.FRONTEND_URL_PROD || process.env.FRONTEND_URL)
  : cleanEnvVar(process.env.FRONTEND_URL_DEV || process.env.FRONTEND_URL || 'http://localhost:5173');

const CHECKOUT_PATH = '/checkout/v1/payment';

// ─── Signature Generator ─────────────────────────────────────────────────────

/**
 * Generate DOKU request signature (HMAC-SHA256).
 *
 * Signature components:
 *   Client-Id:{clientId}\n
 *   Request-Id:{requestId}\n
 *   Request-Timestamp:{timestamp}\n
 *   Request-Target:{path}\n
 *   Digest:{digest}          ← only for POST with body
 *
 * @param {string} requestId   - Unique UUID per request
 * @param {string} timestamp   - ISO8601 UTC (e.g. "2024-01-01T00:00:00Z")
 * @param {string} path        - API path e.g. "/checkout/v1/payment"
 * @param {object|null} body   - JSON body object (null for GET)
 * @returns {string}           - "HMACSHA256=<base64hash>"
 */
export const generateDokuSignature = (requestId, timestamp, path, body = null) => {
  let rawSignature = `Client-Id:${DOKU_CLIENT_ID}\n`;
  rawSignature    += `Request-Id:${requestId}\n`;
  rawSignature    += `Request-Timestamp:${timestamp}\n`;
  rawSignature    += `Request-Target:${path}`;

  if (body !== null) {
    // Digest = Base64( SHA-256( JSON body ) )
    const bodyStr = JSON.stringify(body);
    const digest  = crypto.createHash('sha256').update(bodyStr).digest('base64');
    rawSignature  += `\nDigest:${digest}`;
  }

  const hmac = crypto
    .createHmac('sha256', DOKU_SECRET_KEY)
    .update(rawSignature)
    .digest('base64');

  return `HMACSHA256=${hmac}`;
};

// ─── Webhook Signature Verifier ──────────────────────────────────────────────

/**
 * Verify DOKU webhook notification signature.
 * DOKU sends: Client-Id, Request-Id, Request-Timestamp, Signature in headers.
 * Notification body is the raw JSON string.
 *
 * @param {object} headers  - Incoming request headers
 * @param {string} rawBody  - Raw JSON string of the notification body
 * @returns {boolean}
 */
export const verifyDokuWebhookSignature = (headers, rawBody) => {
  try {
    const clientId   = headers['client-id']         || headers['Client-Id'];
    const requestId  = headers['request-id']        || headers['Request-Id'];
    const timestamp  = headers['request-timestamp'] || headers['Request-Timestamp'];
    const signature  = headers['signature']         || headers['Signature'];

    if (!clientId || !requestId || !timestamp || !signature) {
      log.warn('[DOKU Webhook] Missing required security headers');
      return false;
    }

    // Reconstruct the digest from the raw body
    const digest = crypto.createHash('sha256').update(rawBody).digest('base64');

    let rawSignature = `Client-Id:${clientId}\n`;
    rawSignature    += `Request-Id:${requestId}\n`;
    rawSignature    += `Request-Timestamp:${timestamp}\n`;
    rawSignature    += `Request-Target:/payment/v1/notification\n`;
    rawSignature    += `Digest:${digest}`;

    const expectedHmac = crypto
      .createHmac('sha256', DOKU_SECRET_KEY)
      .update(rawSignature)
      .digest('base64');

    const expectedSignature = `HMACSHA256=${expectedHmac}`;

    // Constant-time comparison to prevent timing attacks
    const sigBuf  = Buffer.from(signature);
    const expBuf  = Buffer.from(expectedSignature);

    if (sigBuf.length !== expBuf.length) {
      log.warn('[DOKU Webhook] Signature length mismatch — possible tampered payload');
      return false;
    }

    return crypto.timingSafeEqual(sigBuf, expBuf);
  } catch (err) {
    log.error(`[DOKU Webhook] Signature verification error: ${err.message}`);
    return false;
  }
};

// ─── Create DOKU Checkout Session ────────────────────────────────────────────

/**
 * Create a DOKU Checkout payment session.
 * Returns { payment_url, invoice_number } on success.
 *
 * @param {object} opts
 * @param {string} opts.invoiceNumber  - Unique order/invoice ID (max 64 chars)
 * @param {number} opts.amount         - Amount in IDR (integer, no decimals)
 * @param {string} opts.description    - Item/service description
 * @param {object} opts.customer       - { name, email }
 * @param {number} [opts.paymentDueMin=1440] - Payment expiry in minutes (default 24 hours)
 * @returns {Promise<{ payment_url: string, invoice_number: string }>}
 */
export const createDokuCheckout = async ({
  invoiceNumber,
  amount,
  description,
  customer,
  paymentDueMin = 1440,
}) => {
  if (!DOKU_CLIENT_ID || !DOKU_SECRET_KEY) {
    throw new Error('DOKU credentials (DOKU_CLIENT_ID, DOKU_SECRET_KEY) are not configured.');
  }

  const requestId  = crypto.randomUUID();
  const timestamp  = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); // strip ms

  const body = {
    order: {
      amount:         amount,
      invoice_number: invoiceNumber,
      currency:       'IDR',
      // callback_url = backend webhook for DOKU to notify payment status
      callback_url:   `${BACKEND_URL}/api/payment/doku-notify`,
      // success_return_url = where user is redirected AFTER successful payment
      success_return_url: `${FRONTEND_URL}?payment=success&orderId=${invoiceNumber}`,
      // callback_url_cancel = where user is redirected if they cancel
      callback_url_cancel: `${FRONTEND_URL}?payment=cancelled&orderId=${invoiceNumber}`,
      auto_redirect:  true,
    },
    payment: {
      payment_due_date: paymentDueMin,
    },
    customer: {
      name:  customer.name  || 'Arbify User',
      email: customer.email || 'user@arbify.id',
    },
    additional_info: {
      item_details: [
        {
          name:     description,
          price:    amount,
          quantity: 1,
        },
      ],
    },
  };

  const signature = generateDokuSignature(requestId, timestamp, CHECKOUT_PATH, body);

  const url = `${DOKU_BASE_URL}${CHECKOUT_PATH}`;

  log.info(`[DOKU] Headers | Client-Id="${DOKU_CLIENT_ID}" (length: ${DOKU_CLIENT_ID.length}) | Secret-Key-Length=${DOKU_SECRET_KEY.length} | Signature="${signature}"`);
  log.info(`[DOKU] Creating checkout | invoiceNumber=${invoiceNumber} | amount=Rp${amount} | env=${DOKU_IS_SANDBOX ? 'sandbox' : 'production'}`);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type':      'application/json',
      'Client-Id':         DOKU_CLIENT_ID,
      'Request-Id':        requestId,
      'Request-Timestamp': timestamp,
      'Signature':         signature,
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
    payment_url:    paymentUrl,
    invoice_number: invoiceNumber,
    request_id:     requestId,
    env:            DOKU_IS_SANDBOX ? 'sandbox' : 'production',
  };
};
