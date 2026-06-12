import crypto from 'crypto';
import { ValidationError } from '../../../shared/utils/customErrors.js';
import { CreateOrder, UpdateOrderProvider } from '../../../infrastructure/database/dbService.js';
import { DokuGateway } from '../../../adapters/gateways/DokuGateway.js';
import { MidtransGateway } from '../../../adapters/gateways/MidtransGateway.js';

const PRICES = {
  STARTER: 75000,
  PRO: 249000,
  ELITE: 525000,
};

const TIER_DESCRIPTIONS = {
  STARTER: 'Arbify STARTER — Akses 50+ koin & real-time scanner',
  PRO: 'Arbify PRO — Whale alerts, heatmap analytics & prioritas scanner',
  ELITE: 'Arbify ELITE — Semua fitur + API key & alert Telegram prioritas',
};

export const CreateCheckout = async ({ user, tier }) => {
  const validTiers = ['STARTER', 'PRO', 'ELITE'];
  if (!validTiers.includes(tier)) {
    throw new ValidationError('Tier tidak valid. Pilih STARTER, PRO, atau ELITE.');
  }

  if (user.role === tier) {
    throw new ValidationError(`Anda sudah berada di tier ${tier}.`);
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const FRONTEND_URL = isProduction
    ? (process.env.FRONTEND_URL_PROD || process.env.FRONTEND_URL || 'https://arbify-frontend.vercel.app')
    : (process.env.FRONTEND_URL_DEV || process.env.FRONTEND_URL || 'http://localhost:5173');

  const amount = PRICES[tier];
  const orderId = 'ARB-' + crypto.randomBytes(8).toString('hex').toUpperCase();
  const description = TIER_DESCRIPTIONS[tier];

  await CreateOrder({
    orderId,
    userId: user.id,
    username: user.username,
    tier,
    amount,
    status: 'pending',
  });

  const customer = {
    name: user.username,
    email: user.email || `${user.username}@arbify.id`,
  };

  try {
    const midtransResult = await MidtransGateway.createTransaction({
      orderId,
      amount,
      description,
      customer,
      frontendUrl: FRONTEND_URL,
    });

    return {
      orderId,
      tier,
      amount,
      provider: 'midtrans',
      snap_token: midtransResult.snap_token,
      redirect_url: midtransResult.redirect_url,
    };
  } catch {
    const dokuResult = await DokuGateway.createCheckout({
      invoiceNumber: orderId,
      amount,
      description,
      customer,
      paymentDueMin: 1440,
    });

    await UpdateOrderProvider(orderId, 'doku');

    return {
      orderId,
      tier,
      amount,
      provider: 'doku',
      payment_url: dokuResult.payment_url,
    };
  }
};
