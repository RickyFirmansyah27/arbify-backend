import crypto from 'crypto';
import { BaseResponse } from '../helper/baseResponse.js';
import { UpdateUserRole, GetUserById, UpdateUserApiKey } from '../service/dbService.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('PaymentController');
const backendUrl = process.env.VITE_BACKEND_URL || 'http://localhost:3000';
const frontendUrl = process.env.VITE_FRONTEND_URL || 'http://localhost:5173';

// In-memory store for simulation payments (orderId -> transaction info)
const pendingPayments = new Map();

// Cleanup expired payments (> 15 minutes) periodically
globalThis.setInterval(() => {
  const now = Date.now();
  const fifteenMins = 15 * 60 * 1000;
  for (const [orderId, tx] of pendingPayments.entries()) {
    if (now - tx.createdAt > fifteenMins) {
      pendingPayments.delete(orderId);
    }
  }
}, 60000);

export const PaymentController = {
  createCheckout: async (c) => {
    try {
      const user = c.get('user');
      const { tier } = await c.req.json();
      const validTiers = ['STARTER', 'PRO', 'ELITE'];
      if (!validTiers.includes(tier)) {
        return BaseResponse(c, 'Tier tidak valid.', 'badRequest');
      }

      const PRICES = {
        STARTER: 99000,
        PRO: 249000,
        ELITE: 749000
      };

      const amount = PRICES[tier];
      const orderId = 'QR-' + crypto.randomBytes(8).toString('hex').toUpperCase();

      // Store in payment store
      pendingPayments.set(orderId, {
        userId: user.id,
        username: user.username,
        tier,
        amount,
        status: 'pending',
        createdAt: Date.now()
      });

      log.info(`Payment checkout created: ${orderId} | User: ${user.username} | Tier: ${tier} | Amount: Rp ${amount}`);

      const checkoutUrl = `${backendUrl}/api/payment/simulate-midtrans?orderId=${orderId}`;

      return BaseResponse(c, 'Checkout berhasil dibuat.', 'success', {
        orderId,
        amount,
        checkoutUrl
      });
    } catch (err) {
      return BaseResponse(c, 'Terjadi kesalahan saat memproses checkout.', 'internalServerError');
    }
  },

  simulatePaymentPage: async (c) => {
    const orderId = c.req.query('orderId');
    if (!orderId || !pendingPayments.has(orderId)) {
      return c.html(`
        <div style="font-family: sans-serif; text-align: center; margin-top: 100px; padding: 20px;">
          <h1 style="color: #e11d48; text-transform: uppercase; font-size: 32px; border: 4px solid black; display: inline-block; padding: 10px 20px; background-color: #ffe4e6; box-shadow: 6px 6px 0px black;">
            Invalid Order ID
          </h1>
          <p style="font-weight: bold; margin-top: 20px;">Order ID ini tidak ditemukan atau sudah kedaluwarsa.</p>
        </div>
      `, 400);
    }

    const tx = pendingPayments.get(orderId);

    // Neo-Brutalist payment interface page
    return c.html(`
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Midtrans Simulator Gateway - Qrypto</title>
        <style>
          body {
            background-color: #f3f4f6;
            font-family: 'Courier New', Courier, monospace;
            margin: 0;
            padding: 20px;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
            color: #000;
          }
          .box {
            background-color: #fff;
            border: 6px solid #000;
            box-shadow: 12px 12px 0px #000;
            width: 100%;
            max-width: 500px;
            padding: 30px;
            box-sizing: border-box;
          }
          .title {
            font-size: 28px;
            font-weight: 900;
            text-transform: uppercase;
            border-bottom: 6px solid #000;
            padding-bottom: 15px;
            margin-top: 0;
            margin-bottom: 25px;
            background-color: #fbbf24;
            padding: 10px;
            border: 4px solid #000;
            text-align: center;
            box-shadow: 4px 4px 0px #000;
          }
          .meta-item {
            font-size: 14px;
            font-weight: bold;
            margin-bottom: 12px;
            display: flex;
            justify-content: space-between;
            border-bottom: 2px dashed #ccc;
            padding-bottom: 6px;
          }
          .meta-value {
            font-weight: 900;
            color: #000;
          }
          .total-box {
            background-color: #a7f3d0;
            border: 4px solid #000;
            padding: 15px;
            font-size: 22px;
            font-weight: 900;
            text-align: center;
            margin: 25px 0;
            box-shadow: 4px 4px 0px #000;
          }
          .btn {
            display: block;
            width: 100%;
            padding: 15px;
            font-size: 16px;
            font-weight: 900;
            text-transform: uppercase;
            text-align: center;
            border: 4px solid #000;
            margin-bottom: 15px;
            cursor: pointer;
            text-decoration: none;
            color: #000;
            box-sizing: border-box;
            transition: all 0.1s;
          }
          .btn-pay {
            background-color: #34d399;
            box-shadow: 5px 5px 0px #000;
          }
          .btn-pay:hover {
            background-color: #10b981;
          }
          .btn-pay:active {
            transform: translate(3px, 3px);
            box-shadow: 2px 2px 0px #000;
          }
          .btn-cancel {
            background-color: #f87171;
            box-shadow: 5px 5px 0px #000;
          }
          .btn-cancel:hover {
            background-color: #ef4444;
          }
          .btn-cancel:active {
            transform: translate(3px, 3px);
            box-shadow: 2px 2px 0px #000;
          }
          .qris-demo {
            border: 4px solid #000;
            padding: 10px;
            text-align: center;
            margin-bottom: 20px;
            background-color: #f9fafb;
          }
          .qris-title {
            font-weight: 900;
            color: #ef4444;
            font-size: 18px;
            margin-bottom: 5px;
          }
        </style>
      </head>
      <body>
        <div class="box">
          <h1 class="title">🇲🇨 MIDTRANS SIMULATOR</h1>
          
          <div class="qris-demo">
            <div class="qris-title">QRIS SPONTAN</div>
            <div style="font-size: 10px; font-weight: bold; margin-bottom: 10px;">SCAN DENGAN APLIKASI BANK ATAU E-WALLET ANDA</div>
            <!-- Mock QR code style -->
            <div style="width: 120px; height: 120px; border: 4px solid #000; background-color: #fff; margin: 0 auto; display: flex; flex-wrap: wrap; justify-content: center; align-content: center;">
              <div style="width: 100px; height: 100px; background-image: radial-gradient(circle, #000 20%, transparent 20%), radial-gradient(circle, #000 20%, transparent 20%); background-size: 10px 10px; background-position: 0 0, 5px 5px;"></div>
            </div>
          </div>

          <div class="meta-item">
            <span>LAYANAN:</span>
            <span class="meta-value">Qrypto SaaS Subscription</span>
          </div>
          <div class="meta-item">
            <span>AKUN USER:</span>
            <span class="meta-value">${tx.username.toUpperCase()}</span>
          </div>
          <div class="meta-item">
            <span>TIER DIPILIH:</span>
            <span class="meta-value" style="color: #2563eb;">${tx.tier}</span>
          </div>
          <div class="meta-item">
            <span>ORDER ID:</span>
            <span class="meta-value">${orderId}</span>
          </div>

          <div class="total-box">
            TOTAL: Rp ${tx.amount.toLocaleString('id-ID')}
          </div>

          <form id="payForm" method="POST" action="/api/payment/webhook">
            <input type="hidden" name="order_id" value="${orderId}">
            <input type="hidden" name="transaction_status" value="settlement">
            <button type="submit" class="btn btn-pay">BAYAR SEKARANG (SIMULASI SUKSES)</button>
          </form>

          <a href="${frontendUrl}?payment=cancelled&orderId=${orderId}" class="btn btn-cancel">BATALKAN PEMBAYARAN</a>
        </div>

        <script>
          // Intercept submit to make it a simulated webhook call and then redirect
          document.getElementById('payForm').addEventListener('submit', async function(e) {
            e.preventDefault();
            const formData = new FormData(this);
            
            try {
              const response = await fetch(this.action, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  order_id: '${orderId}',
                  transaction_status: 'settlement'
                })
              });
              
              if (response.ok) {
                window.location.href = '${frontendUrl}?payment=success&orderId=${orderId}&tier=${tx.tier}';
              } else {
                alert('Gagal mengirim webhook simulasi pembayaran.');
              }
            } catch (err) {
              alert('Koneksi error: Gagal menghubungkan ke backend untuk webhook.');
            }
          });
        </script>
      </body>
      </html>
    `);
  },

  webhookCallback: async (c) => {
    try {
      // Hono request body can be parsed as JSON. Midtrans webhooks are JSON.
      // If triggered by form simulation, it is also JSON.
      const body = await c.req.json();
      const orderId = body.order_id;
      const status = body.transaction_status;

      log.info(`Payment webhook callback received for ${orderId} | Status: ${status}`);

      if (!orderId || !pendingPayments.has(orderId)) {
        return c.json({ success: false, message: 'Order not found' }, 404);
      }

      const tx = pendingPayments.get(orderId);

      if (status === 'settlement') {
        // Upgrade role in database
        await UpdateUserRole(tx.userId, tx.tier);
        
        // If elite, generate api key
        let apiKey = null;
        if (tx.tier === 'ELITE') {
          apiKey = 'qr_' + crypto.randomBytes(16).toString('hex');
          await UpdateUserApiKey(tx.userId, apiKey);
        }

        log.info(`User ${tx.username} successfully upgraded to role ${tx.tier} via payment Settlement.`);
        
        // Mark payment as settled
        tx.status = 'settled';
        pendingPayments.set(orderId, tx);

        return c.json({ success: true, message: 'Upgrade success' });
      }

      return c.json({ success: true, message: 'Status ignored' });
    } catch (err) {
      log.error(`Payment webhook callback failed: ${err.message}`);
      return c.json({ success: false, message: 'Webhook failed' }, 500);
    }
  }
};
