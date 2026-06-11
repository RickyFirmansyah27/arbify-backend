import nodemailer from 'nodemailer';
import { Logger } from '../../infrastructure/logger/index.js';

const log = Logger.with('EmailGateway');

let _transporter = null;

const getTransporter = () => {
  if (_transporter) {
    return _transporter;
  }

  _transporter = nodemailer.createTransport({
    host:   process.env.SMTP_HOST   || 'smtp.sumopod.com',
    port:   Number(process.env.SMTP_PORT) || 465,
    secure: true,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    tls: { rejectUnauthorized: false },
  });

  return _transporter;
};

const FROM = process.env.SMTP_FROM || '"Arbify Indonesia" <noreply@arbify.id>';

const getAppUrl = () => {
  const env = process.env.NODE_ENV;
  if (env === 'production') {
    return process.env.FRONTEND_URL_PROD || 'https://arbify-frontend.vercel.app';
  }
  return process.env.FRONTEND_URL_DEV || 'http://localhost:5173';
};

const getBackendUrl = () => {
  const env = process.env.NODE_ENV;
  if (env === 'production') {
    return process.env.BACKEND_URL_PROD || 'https://arbify-backend.fly.dev';
  }
  return process.env.BACKEND_URL_DEV || 'http://localhost:8080';
};

const emailWrapper = (content) => `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Arbify Indonesia</title>
  <style>
    body { margin: 0; padding: 0; background: #f4f4f0; font-family: 'Helvetica Neue', Arial, sans-serif; }
    .wrapper { max-width: 540px; margin: 32px auto; background: #ffffff; border: 4px solid #000; box-shadow: 6px 6px 0 #000; }
    .header { background: #facc15; border-bottom: 4px solid #000; padding: 24px 28px; }
    .header h1 { margin: 0; font-size: 28px; font-weight: 900; text-transform: uppercase; letter-spacing: -1px; color: #000; }
    .header p { margin: 4px 0 0; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #4b4b4b; letter-spacing: 2px; }
    .body { padding: 28px; color: #111; }
    .body p { font-size: 14px; line-height: 1.6; margin: 0 0 16px; }
    .cta { display: inline-block; background: #facc15; color: #000000; font-weight: 900; font-size: 14px; text-transform: uppercase; padding: 14px 28px; text-decoration: none; border: 2px solid #000000; border-radius: 8px; box-shadow: 3px 3px 0 #000000; letter-spacing: 1px; margin: 8px 0; }
    .cta:hover { background: #eab308; }
    .footer { border-top: 4px solid #000; padding: 16px 28px; background: #f4f4f0; font-size: 11px; color: #666; font-weight: 700; text-transform: uppercase; }
    .tag { display: inline-block; background: #4ade80; border: 2px solid #000; padding: 2px 8px; font-size: 10px; font-weight: 900; text-transform: uppercase; margin-bottom: 12px; }
    .divider { border: none; border-top: 3px solid #000; margin: 20px 0; }
    .mono { font-family: monospace; background: #f0f0f0; border: 2px solid #000; padding: 10px 14px; font-size: 13px; word-break: break-all; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>Arbify</h1>
      <p>Indonesian Arbitrage Matrix</p>
    </div>
    <div class="body">
      ${content}
    </div>
    <div class="footer">
      © 2025 Arbify Indonesia · Pesan ini dikirim otomatis, jangan balas email ini.<br/>
      Data scanner bersifat informatif. Selalu verifikasi sebelum eksekusi transaksi.
    </div>
  </div>
</body>
</html>
`;

export class EmailGateway {
  static async sendMail({ to, subject, html }) {
    if (process.env.NODE_ENV === 'test') {
      const mockMessageId = `<mock-msg-${Date.now()}@arbify.id>`;
      log.info(`Email sent to ${to} | Subject: "${subject}" | MessageID: ${mockMessageId} (MOCKED)`);
      return { success: true, messageId: mockMessageId };
    }
    try {
      const transporter = getTransporter();
      const info = await transporter.sendMail({ from: FROM, to, subject, html });
      log.info(`Email sent to ${to} | Subject: "${subject}" | MessageID: ${info.messageId}`);
      return { success: true, messageId: info.messageId };
    } catch (err) {
      log.error(`Failed to send email to ${to}: ${err.message}`);
      return { success: false, error: err.message };
    }
  }

  static async sendVerificationEmail({ email, username, token }) {
    const backendUrl = getBackendUrl();
    const verifyUrl = `${backendUrl}/api/auth/verify-email/${token}?email=${encodeURIComponent(email)}`;
    const isProd = process.env.NODE_ENV === 'production';

    const html = emailWrapper(`
      <span class="tag">Verifikasi Email</span>
      <p>Hei <strong>${username}</strong>! 👋</p>
      <p>
        Terima kasih telah mendaftar di <strong>Arbify Indonesia</strong> — platform scanner arbitrase kripto real-time nomor 1 di Indonesia.
      </p>
      <p>Klik tombol di bawah untuk memverifikasi email Anda dan mengaktifkan akun:</p>
      <p style="text-align:center; margin: 24px 0;">
        <a href="${verifyUrl}" class="cta" style="background-color: #facc15 !important; color: #000000 !important; border: 2px solid #000000 !important; border-radius: 8px !important; box-shadow: 3px 3px 0px #000000 !important; font-family: sans-serif !important; font-weight: 800 !important; font-size: 15px !important; text-decoration: none !important; display: inline-block !important; padding: 14px 32px !important; text-transform: uppercase !important; letter-spacing: 0.5px !important; transition: all 0.2s ease !important;">✓ Verifikasi Email Saya</a>
      </p>
      ${!isProd ? `
        <hr class="divider"/>
        <p style="font-size:12px; color:#666;">
          Jika tombol tidak berfungsi, salin URL ini ke browser Anda:
        </p>
        <div class="mono">${verifyUrl}</div>
      ` : ''}
      <p style="font-size:12px; color:#888; margin-top:16px;">
        ⚠️ Link verifikasi ini berlaku selama <strong>24 jam</strong>. Jika Anda tidak mendaftar, abaikan email ini.
      </p>
    `);

    return this.sendMail({
      to: email,
      subject: '✅ Verifikasi Email Akun Arbify Anda',
      html,
    });
  }

  static async sendResetPasswordEmail({ email, username, token }) {
    const appUrl = getAppUrl();
    const resetUrl = `${appUrl}/reset-password?token=${token}&email=${encodeURIComponent(email)}`;
    const isProd = process.env.NODE_ENV === 'production';

    const html = emailWrapper(`
      <span class="tag" style="background:#f43f5e; color:#fff;">Reset Password</span>
      <p>Hei <strong>${username}</strong>! 👋</p>
      <p>
        Kami menerima permintaan untuk merestart/mengatur ulang password akun Arbify Indonesia Anda.
      </p>
      <p>Klik tombol di bawah ini untuk mengganti password Anda dengan yang baru:</p>
      <p style="text-align:center; margin: 24px 0;">
        <a href="${resetUrl}" class="cta" style="background-color: #f43f5e !important; color: #ffffff !important; border: 2px solid #000000 !important; border-radius: 8px !important; box-shadow: 3px 3px 0px #000000 !important; font-family: sans-serif !important; font-weight: 800 !important; font-size: 15px !important; text-decoration: none !important; display: inline-block !important; padding: 14px 32px !important; text-transform: uppercase !important; letter-spacing: 0.5px !important; transition: all 0.2s ease !important;">✓ Atur Ulang Password</a>
      </p>
      ${!isProd ? `
        <hr class="divider"/>
        <p style="font-size:12px; color:#666;">
          Jika tombol tidak berfungsi, salin URL ini ke browser Anda:
        </p>
        <div class="mono">${resetUrl}</div>
      ` : ''}
      <p style="font-size:12px; color:#888; margin-top:16px;">
        ⚠️ Link reset password ini hanya berlaku selama <strong>1 jam</strong>. Jika Anda tidak meminta pengaturan ulang ini, silakan abaikan email ini dengan aman.
      </p>
    `);

    return this.sendMail({
      to: email,
      subject: '🔑 Atur Ulang Password Akun Arbify Anda',
      html,
    });
  }

  static async sendUpgradeConfirmationEmail({ email, username, tier, orderId }) {
    const appUrl = getAppUrl();

    const tierEmoji = { STARTER: '⚡', PRO: '💎', ELITE: '👑' }[tier] || '🎉';
    const tierColor = { STARTER: '#22d3ee', PRO: '#4ade80', ELITE: '#facc15' }[tier] || '#facc15';

    const html = emailWrapper(`
      <span class="tag" style="background:${tierColor};">Upgrade Berhasil!</span>
      <p>Hei <strong>${username}</strong>! 🎉</p>
      <p>
        Pembayaran Anda telah berhasil diverifikasi. Akun Arbify Anda sekarang telah di-upgrade ke tier
        <strong style="font-size:16px;">${tierEmoji} ${tier}</strong>!
      </p>
      <p>Anda sekarang dapat menikmati:</p>
      <ul style="font-size:14px; line-height:1.8; padding-left:20px;">
        ${tier === 'STARTER' ? `
          <li>Scan real-time 5 detik untuk semua koin</li>
          <li>Akses ke 50+ aset digital</li>
          <li>Activity Log feed 10 sinyal</li>
        ` : ''}
        ${tier === 'PRO' ? `
          <li>Semua fitur STARTER</li>
          <li>Score Breakdown komponen arbitrase</li>
          <li>Trade Journal P&amp;L + Auto-Fill</li>
          <li>Notifikasi Bot Telegram instan</li>
          <li>Activity Log feed 20 sinyal</li>
        ` : ''}
        ${tier === 'ELITE' ? `
          <li>Semua fitur PRO</li>
          <li>Akses White Label API (API Key)</li>
          <li>Activity Log feed unlimited</li>
          <li>Prioritas support</li>
        ` : ''}
      </ul>
      <hr class="divider"/>
      <p><strong>Detail Transaksi:</strong></p>
      <div class="mono">Order ID: ${orderId}<br/>Tier: ${tier}<br/>Status: LUNAS ✓</div>
      <p style="text-align:center; margin: 24px 0;">
        <a href="${appUrl}/scanner" class="cta" style="background-color: #facc15 !important; color: #000000 !important; border: 2px solid #000000 !important; border-radius: 8px !important; box-shadow: 3px 3px 0px #000000 !important; font-family: sans-serif !important; font-weight: 800 !important; font-size: 15px !important; text-decoration: none !important; display: inline-block !important; padding: 14px 32px !important; text-transform: uppercase !important; letter-spacing: 0.5px !important; transition: all 0.2s ease !important;">🚀 Mulai Gunakan Arbify ${tier}</a>
      </p>
      <p style="font-size:12px; color:#888;">
        Terima kasih telah mempercayai Arbify Indonesia. Hubungi kami melalui Telegram jika ada pertanyaan.
      </p>
    `);

    return this.sendMail({
      to: email,
      subject: `${tierEmoji} Akun Anda Berhasil Diupgrade ke ${tier} — Arbify Indonesia`,
      html,
    });
  }

  static async verifySmtpConnection() {
    try {
      const transporter = getTransporter();
      await transporter.verify();
      log.info('SMTP connection verified successfully (Sumopod).');
      return true;
    } catch (err) {
      log.warn(`SMTP connection verification failed: ${err.message}`);
      return false;
    }
  }
}
