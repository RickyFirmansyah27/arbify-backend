import crypto from 'crypto';
import { BaseResponse } from '../helper/baseResponse.js';
import {
  UpdateUserRole,
  UpdateUserApiKey,
  CreateOrder,
  GetOrderById,
  GetUserById,
  UpdateOrderStatus,
} from '../service/dbService.js';
import { createDokuCheckout, verifyDokuWebhookSignature } from '../service/dokuService.js';
import {
  createMidtransTransaction,
  verifyMidtransWebhookSignature,
  parseMidtransTransactionStatus,
  MIDTRANS_ENV,
} from '../service/midtransService.js';
import { sendUpgradeConfirmationEmail } from '../service/emailService.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('PaymentController');

const isProduction = process.env.NODE_ENV === 'production';

const FRONTEND_URL = isProduction
  ? (process.env.FRONTEND_URL_PROD || process.env.FRONTEND_URL || 'https://arbify-frontend.vercel.app')
  : (process.env.FRONTEND_URL_DEV || process.env.FRONTEND_URL || 'http://localhost:5173');

// ─── Tier Pricing ─────────────────────────────────────────────────────────────

const PRICES = {
  STARTER: 75000,
  PRO:     249000,
  ELITE:   525000,
};

const TIER_DESCRIPTIONS = {
  STARTER: 'Arbify STARTER — Akses 50+ koin & real-time scanner',
  PRO:     'Arbify PRO — Whale alerts, heatmap analytics & prioritas scanner',
  ELITE:   'Arbify ELITE — Semua fitur + API key & alert Telegram prioritas',
};

// ─── Shared: Upgrade User After Successful Payment ────────────────────────────

/**
 * Shared logic to upgrade user role, generate API key for ELITE,
 * mark order as settled, and fire upgrade email.
 * @param {object} order - Order row from DB
 * @param {string} orderId
 */
async function processSuccessfulPayment(order, orderId) {
  await UpdateUserRole(order.user_id, order.tier);

  if (order.tier === 'ELITE') {
    const apiKey = 'qr_' + crypto.randomBytes(16).toString('hex');
    await UpdateUserApiKey(order.user_id, apiKey);
  }

  await UpdateOrderStatus(orderId, 'settled');

  // Non-blocking email
  GetUserById(order.user_id)
    .then(user => {
      if (user?.email) {
        return sendUpgradeConfirmationEmail({
          email:    user.email,
          username: order.username,
          tier:     order.tier,
          orderId,
        });
      }
    })
    .catch(err => log.warn(`Upgrade email failed for ${order.username}: ${err.message}`));
}

export const PaymentController = {
  // ── POST /api/payment/checkout ──────────────────────────────────────────────
  // Tries Midtrans Snap first; falls back to DOKU if Midtrans fails.
  createCheckout: async (c) => {
    try {
      const user = c.get('user');
      const { tier } = await c.req.json();

      const validTiers = ['STARTER', 'PRO', 'ELITE'];
      if (!validTiers.includes(tier)) {
        return BaseResponse(c, 'Tier tidak valid. Pilih STARTER, PRO, atau ELITE.', 'badRequest');
      }

      if (user.role === tier) {
        return BaseResponse(c, `Anda sudah berada di tier ${tier}.`, 'badRequest');
      }

      const amount      = PRICES[tier];
      const orderId     = 'ARB-' + crypto.randomBytes(8).toString('hex').toUpperCase();
      const description = TIER_DESCRIPTIONS[tier];

      // Persist order BEFORE calling any payment gateway
      await CreateOrder({
        orderId,
        userId:    user.id,
        username:  user.username,
        tier,
        amount,
        status:    'pending',
      });

      const customer = {
        name:  user.username,
        email: user.email || `${user.username}@arbify.id`,
      };

      // ── 1. Try Midtrans Snap (primary) ───────────────────────────────────────
      try {
        const midtransResult = await createMidtransTransaction({
          orderId,
          amount,
          description,
          customer,
          frontendUrl: FRONTEND_URL,
        });

        log.info(`✅ Checkout via Midtrans | orderId=${orderId} | user=${user.username} | tier=${tier} | env=${MIDTRANS_ENV}`);

        return BaseResponse(c, 'Checkout berhasil dibuat. Silakan selesaikan pembayaran.', 'success', {
          orderId,
          tier,
          amount,
          provider:     'midtrans',
          snap_token:   midtransResult.snap_token,
          redirect_url: midtransResult.redirect_url,
          env:          MIDTRANS_ENV, // 'sandbox' or 'production' — from MIDTRANS_ENV override
        });
      } catch (midtransErr) {
        log.warn(`⚠️ Midtrans gagal (${midtransErr.message}) — mencoba DOKU sebagai fallback...`);
      }

      // ── 2. Fallback: DOKU ────────────────────────────────────────────────────
      const dokuResult = await createDokuCheckout({
        invoiceNumber: orderId,
        amount,
        description,
        customer,
        paymentDueMin: 1440,
      });

      log.info(`✅ Checkout via DOKU (fallback) | orderId=${orderId} | user=${user.username} | tier=${tier}`);

      return BaseResponse(c, 'Checkout berhasil dibuat. Silakan selesaikan pembayaran.', 'success', {
        orderId,
        tier,
        amount,
        provider:    'doku',
        payment_url: dokuResult.payment_url,
        env:         dokuResult.env,
      });

    } catch (err) {
      log.error(`Checkout error: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat memproses checkout. Silakan coba lagi.', 'internalServerError');
    }
  },

  // ── POST /api/payment/midtrans-notify ─────────────────────────────────────
  // Receives and processes Midtrans payment notification webhook.
  // Midtrans docs: https://docs.midtrans.com/reference/handling-notifications
  midtransNotify: async (c) => {
    let notification;
    try {
      notification = await c.req.json();
    } catch {
      log.error('[Midtrans Webhook] Failed to parse JSON body');
      return c.json({ success: false, message: 'Invalid JSON' }, 400);
    }

    const orderId           = notification?.order_id;
    const transactionStatus = notification?.transaction_status;

    log.info(`[Midtrans Webhook] Received | orderId=${orderId} | status=${transactionStatus} | fraud=${notification?.fraud_status}`);

    if (!orderId) {
      log.warn('[Midtrans Webhook] Missing order_id in notification');
      return c.json({ success: false, message: 'Missing order_id' }, 400);
    }

    // ── 1. Verify signature ───────────────────────────────────────────────────
    if (isProduction) {
      const isValid = verifyMidtransWebhookSignature(notification);
      if (!isValid) {
        log.warn('[Midtrans Webhook] ⚠️ Signature verification FAILED — rejecting notification');
        return c.json({ success: false, message: 'Invalid signature' }, 403);
      }
    } else {
      log.info('[Midtrans Webhook] [DEV MODE] Bypassing signature verification');
    }

    // ── 2. Load order from DB ─────────────────────────────────────────────────
    const order = await GetOrderById(orderId);
    if (!order) {
      log.warn(`[Midtrans Webhook] Order not found: ${orderId}`);
      return c.json({ success: true, message: 'Order not found — acknowledged' });
    }

    // Idempotency check
    if (order.status === 'settled') {
      log.info(`[Midtrans Webhook] Order ${orderId} already settled — skipping`);
      return c.json({ success: true, message: 'Already processed' });
    }

    // ── 3. Handle payment status ──────────────────────────────────────────────
    const normalizedStatus = parseMidtransTransactionStatus(notification);

    if (normalizedStatus === 'SUCCESS') {
      await processSuccessfulPayment(order, orderId);
      log.info(`✅ [Midtrans Webhook] Payment SUCCESS | User: ${order.username} | Tier: ${order.tier} | OrderId: ${orderId}`);
      return c.json({ success: true, message: 'Payment processed' });
    }

    if (normalizedStatus === 'FAILED') {
      await UpdateOrderStatus(orderId, 'failed');
      log.info(`[Midtrans Webhook] Payment FAILED | orderId=${orderId}`);
      return c.json({ success: true, message: 'Payment failed acknowledged' });
    }

    if (normalizedStatus === 'EXPIRED') {
      await UpdateOrderStatus(orderId, 'expired');
      log.info(`[Midtrans Webhook] Payment EXPIRED | orderId=${orderId}`);
      return c.json({ success: true, message: 'Payment expired acknowledged' });
    }

    // PENDING or other — no action
    log.info(`[Midtrans Webhook] Status=${normalizedStatus} for orderId=${orderId} — no action`);
    return c.json({ success: true, message: 'Status acknowledged' });
  },

  // ── POST /api/payment/doku-notify ──────────────────────────────────────────
  // Receives and processes DOKU payment notification webhook.
  dokuNotify: async (c) => {
    let rawBody;
    try {
      rawBody = await c.req.text();
    } catch {
      log.error('[DOKU Webhook] Failed to read raw request body');
      return c.json({ success: false, message: 'Invalid request body' }, 400);
    }

    // ── 1. Verify DOKU signature ──────────────────────────────────────────────
    let isValid = true;

    if (isProduction) {
      const headers = c.req.raw.headers;
      const headersObj = {};
      headers.forEach((value, key) => { headersObj[key.toLowerCase()] = value; });
      isValid = verifyDokuWebhookSignature(headersObj, rawBody, c.req.path);
    } else {
      log.info('[DOKU Webhook] [DEV MODE] Bypassing signature verification');
    }

    if (!isValid) {
      log.warn('[DOKU Webhook] ⚠️ Signature verification FAILED — rejecting');
      return c.json({ success: false, message: 'Invalid signature' }, 403);
    }

    // ── 2. Parse notification ─────────────────────────────────────────────────
    let notification;
    try {
      notification = JSON.parse(rawBody);
    } catch {
      log.error('[DOKU Webhook] Failed to parse JSON notification body');
      return c.json({ success: false, message: 'Invalid JSON' }, 400);
    }

    const orderId           = notification?.order?.invoice_number;
    const transactionStatus = notification?.transaction?.status;
    const amount            = notification?.order?.amount;

    log.info(`[DOKU Webhook] Received | orderId=${orderId} | status=${transactionStatus} | amount=${amount}`);

    if (!orderId) {
      log.warn('[DOKU Webhook] Missing invoice_number in notification body');
      return c.json({ success: false, message: 'Missing order ID' }, 400);
    }

    // ── 3. Load order from DB ─────────────────────────────────────────────────
    const order = await GetOrderById(orderId);
    if (!order) {
      log.warn(`[DOKU Webhook] Order not found in DB: ${orderId}`);
      return c.json({ success: true, message: 'Order not found — acknowledged' });
    }

    if (order.status === 'settled') {
      log.info(`[DOKU Webhook] Order ${orderId} already settled — skipping`);
      return c.json({ success: true, message: 'Already processed' });
    }

    // ── 4. Handle payment status ──────────────────────────────────────────────
    if (transactionStatus === 'SUCCESS') {
      await processSuccessfulPayment(order, orderId);
      log.info(`✅ [DOKU Webhook] Payment SUCCESS | User: ${order.username} | Tier: ${order.tier} | OrderId: ${orderId}`);
      return c.json({ success: true, message: 'Payment processed' });
    }

    if (transactionStatus === 'FAILED' || transactionStatus === 'EXPIRED') {
      await UpdateOrderStatus(orderId, transactionStatus.toLowerCase());
      log.info(`[DOKU Webhook] Payment ${transactionStatus} | orderId=${orderId}`);
      return c.json({ success: true, message: `Payment ${transactionStatus.toLowerCase()} acknowledged` });
    }

    log.info(`[DOKU Webhook] Status=${transactionStatus} for orderId=${orderId} — no action taken`);
    return c.json({ success: true, message: 'Status acknowledged' });
  },

  // ── GET /api/payment/status/:orderId ───────────────────────────────────────
  getPaymentStatus: async (c) => {
    try {
      const user    = c.get('user');
      const orderId = c.req.param('orderId');

      if (!orderId) {
        return BaseResponse(c, 'Order ID wajib diisi.', 'badRequest');
      }

      const order = await GetOrderById(orderId);

      if (!order || order.user_id !== user.id) {
        return BaseResponse(c, 'Order tidak ditemukan.', 'notFound');
      }

      return BaseResponse(c, 'Status order berhasil diambil.', 'success', {
        orderId:   order.order_id,
        tier:      order.tier,
        amount:    order.amount,
        status:    order.status,
        createdAt: order.created_at,
      });
    } catch (err) {
      log.error(`getPaymentStatus error: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat mengambil status order.', 'internalServerError');
    }
  },
};
