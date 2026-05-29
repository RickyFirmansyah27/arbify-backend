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
import { sendUpgradeConfirmationEmail } from '../service/emailService.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('PaymentController');

const FRONTEND_URL = process.env.FRONTEND_URL || process.env.VITE_FRONTEND_URL || 'http://localhost:5173';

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

export const PaymentController = {
  // ── POST /api/payment/checkout ──────────────────────────────────────────────
  // Creates a real DOKU payment session and returns the payment_url.
  createCheckout: async (c) => {
    try {
      const user = c.get('user');
      const { tier } = await c.req.json();

      const validTiers = ['STARTER', 'PRO', 'ELITE'];
      if (!validTiers.includes(tier)) {
        return BaseResponse(c, 'Tier tidak valid. Pilih STARTER, PRO, atau ELITE.', 'badRequest');
      }

      // Prevent double-upgrade to the same tier
      if (user.role === tier) {
        return BaseResponse(c, `Anda sudah berada di tier ${tier}.`, 'badRequest');
      }

      const amount      = PRICES[tier];
      const orderId     = 'ARB-' + crypto.randomBytes(8).toString('hex').toUpperCase();
      const description = TIER_DESCRIPTIONS[tier];

      // Persist order to DB BEFORE calling DOKU (prevents orphaned payments)
      await CreateOrder({
        orderId,
        userId:    user.id,
        username:  user.username,
        tier,
        amount,
        status:    'pending',
      });

      // Create DOKU checkout session
      const dokuResult = await createDokuCheckout({
        invoiceNumber: orderId,
        amount,
        description,
        customer: {
          name:  user.username,
          // Use real user email so DOKU receipt reaches the actual user
          email: user.email || `${user.username}@arbify.id`,
        },
        paymentDueMin: 1440, // 24 hours
      });

      log.info(`Checkout created | orderId=${orderId} | user=${user.username} | tier=${tier} | amount=Rp${amount}`);

      return BaseResponse(c, 'Checkout berhasil dibuat. Silakan selesaikan pembayaran.', 'success', {
        orderId,
        tier,
        amount,
        payment_url: dokuResult.payment_url,
        env:         dokuResult.env,
      });
    } catch (err) {
      log.error(`Checkout error: ${err.message}`);

      // Surface DOKU-specific errors to the client for better UX
      const isDokuError = err.message.startsWith('DOKU');
      if (isDokuError) {
        return BaseResponse(c, `Gagal membuat sesi pembayaran: ${err.message}`, 'internalServerError');
      }

      return BaseResponse(c, 'Terjadi kesalahan saat memproses checkout. Silakan coba lagi.', 'internalServerError');
    }
  },

  // ── POST /api/payment/doku-notify ──────────────────────────────────────────
  // Receives and processes DOKU payment notification webhook.
  // DOKU docs: https://developers.doku.com/accept-payment/direct-api/snap
  dokuNotify: async (c) => {
    let rawBody;
    try {
      // Read raw body for signature verification (MUST be done before JSON parse)
      rawBody = await c.req.text();
    } catch {
      log.error('[DOKU Webhook] Failed to read raw request body');
      return c.json({ success: false, message: 'Invalid request body' }, 400);
    }

    // ── 1. Verify DOKU signature ──────────────────────────────────────────────
    const isProduction = process.env.NODE_ENV === 'production';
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
      log.warn('[DOKU Webhook] ⚠️ Signature verification FAILED — possible spoofed notification. Rejecting.');
      // Return 200 to prevent DOKU from resending (idempotency),
      // but do NOT process the payment.
      return c.json({ success: false, message: 'Invalid signature' }, 403);
    }

    // ── 2. Parse notification body ────────────────────────────────────────────
    let notification;
    try {
      notification = JSON.parse(rawBody);
    } catch {
      log.error('[DOKU Webhook] Failed to parse JSON notification body');
      return c.json({ success: false, message: 'Invalid JSON' }, 400);
    }

    const orderId          = notification?.order?.invoice_number;
    const transactionStatus = notification?.transaction?.status;
    const amount           = notification?.order?.amount;

    log.info(`[DOKU Webhook] Received | orderId=${orderId} | status=${transactionStatus} | amount=${amount}`);

    if (!orderId) {
      log.warn('[DOKU Webhook] Missing invoice_number in notification body');
      return c.json({ success: false, message: 'Missing order ID' }, 400);
    }

    // ── 3. Load order from DB ─────────────────────────────────────────────────
    const order = await GetOrderById(orderId);
    if (!order) {
      log.warn(`[DOKU Webhook] Order not found in DB: ${orderId}`);
      // Return 200 so DOKU stops retrying — order may have expired or been removed
      return c.json({ success: true, message: 'Order not found — acknowledged' });
    }

    // Idempotency check: don't re-process already settled orders
    if (order.status === 'settled') {
      log.info(`[DOKU Webhook] Order ${orderId} already settled — skipping duplicate notification`);
      return c.json({ success: true, message: 'Already processed' });
    }

    // ── 4. Handle payment statuses ────────────────────────────────────────────
    if (transactionStatus === 'SUCCESS') {
      // Upgrade user role in DB
      await UpdateUserRole(order.user_id, order.tier);

      // Generate API key for ELITE tier
      if (order.tier === 'ELITE') {
        const apiKey = 'qr_' + crypto.randomBytes(16).toString('hex');
        await UpdateUserApiKey(order.user_id, apiKey);
      }

      // Mark order as settled
      await UpdateOrderStatus(orderId, 'settled');

      // Send upgrade confirmation email (non-blocking)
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

      log.info(`✅ [DOKU Webhook] Payment SUCCESS | User: ${order.username} | Tier: ${order.tier} | OrderId: ${orderId}`);

      return c.json({ success: true, message: 'Payment processed' });
    }

    if (transactionStatus === 'FAILED' || transactionStatus === 'EXPIRED') {
      await UpdateOrderStatus(orderId, transactionStatus.toLowerCase());
      log.info(`[DOKU Webhook] Payment ${transactionStatus} | orderId=${orderId}`);
      return c.json({ success: true, message: `Payment ${transactionStatus.toLowerCase()} acknowledged` });
    }

    // Other statuses (PENDING, etc.) — acknowledge without action
    log.info(`[DOKU Webhook] Status=${transactionStatus} for orderId=${orderId} — no action taken`);
    return c.json({ success: true, message: 'Status acknowledged' });
  },

  // ── GET /api/payment/status/:orderId ───────────────────────────────────────
  // Frontend polls this to check payment status after redirect back.
  getPaymentStatus: async (c) => {
    try {
      const user    = c.get('user');
      const orderId = c.req.param('orderId');

      if (!orderId) {
        return BaseResponse(c, 'Order ID wajib diisi.', 'badRequest');
      }

      const order = await GetOrderById(orderId);

      // Only expose order info to the owner user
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
