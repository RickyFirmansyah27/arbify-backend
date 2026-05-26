import { Hono } from 'hono';
import { PaymentController } from '../controllers/paymentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

export const paymentRoute = new Hono();

paymentRoute.post('/checkout', requireAuth, PaymentController.createCheckout);
paymentRoute.get('/simulate-midtrans', PaymentController.simulatePaymentPage);
paymentRoute.post('/webhook', PaymentController.webhookCallback);
