import { Hono } from 'hono';
import { PaymentController } from '../../../adapters/controllers/PaymentController.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { strictRateLimiter } from '../../middleware/rateLimiter.js';

export const paymentRoute = new Hono();

// Protected: user must be authenticated to create a checkout, rate limited strictly
paymentRoute.post('/checkout', strictRateLimiter(), requireAuth, PaymentController.createCheckout);

// Public: Midtrans sends webhook notifications here (no auth — verified by signature)
paymentRoute.post('/midtrans-notify', PaymentController.midtransNotify);

// Public: DOKU sends webhook notifications here (no auth — verified by signature)
paymentRoute.post('/doku-notify', PaymentController.dokuNotify);

// Protected: frontend polls for payment status after redirect
paymentRoute.get('/status/:orderId', requireAuth, PaymentController.getPaymentStatus);
