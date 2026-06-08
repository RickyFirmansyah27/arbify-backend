import crypto from 'crypto';
import { sign } from 'hono/jwt';
import { setCookie, deleteCookie } from 'hono/cookie';
import { JWT_SECRET, HASH_VERSION } from '../config/authConfig.js';
import {
  CreateUser, CreateUserWithVerification, GetUserByUsername, GetUserByEmail, UpdateUserRole,
  UpdateUserTelegramChatId, UpdateUserApiKey, LogAffiliateClick,
  UpdateUserOnboardingCompleted,
  SetEmailVerificationToken, GetUserByVerificationToken, MarkEmailVerified,
} from '../service/dbService.js';
import { sendVerificationEmail } from '../service/emailService.js';
import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../helper/logger.js';
import { BlacklistToken } from '../service/tokenBlacklist.js';

const log = Logger.with('AuthController');

/** Current PBKDF2 iterations (NIST SP 800-132 recommendation for sha512) */
const PBKDF2_ITERATIONS_V2 = 310_000;
/** Legacy iterations — used only for verifying old passwords */
const PBKDF2_ITERATIONS_V1 = 1_000;

/**
 * Hash password securely using Node.js native crypto pbkdf2 (async).
 * New passwords use v2 format: `v2:salt:hash` (310,000 iterations).
 * @param {string} password
 * @returns {Promise<string>}
 */
export const HashPassword = (password) => {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.pbkdf2(password, salt, PBKDF2_ITERATIONS_V2, 64, 'sha512', (err, derivedKey) => {
      if (err) reject(err);
      else resolve(`v${HASH_VERSION.V2}:${salt}:${derivedKey.toString('hex')}`);
    });
  });
};

/**
 * Verify password matching. Supports both v1 (legacy sync 1k iters) and v2 (async 310k iters).
 * @param {string} password
 * @param {string} storedHash
 * @returns {Promise<boolean>}
 */
export const VerifyPassword = (password, storedHash) => {
  return new Promise((resolve, reject) => {
    if (!storedHash || !storedHash.includes(':')) {
      resolve(false);
      return;
    }

    // Detect version by prefix: 'v2:salt:hash' vs legacy 'salt:hash'
    const isV2 = storedHash.startsWith('v2:');
    const iterations = isV2 ? PBKDF2_ITERATIONS_V2 : PBKDF2_ITERATIONS_V1;
    const parts = isV2 ? storedHash.split(':').slice(1) : storedHash.split(':');

    if (parts.length < 2) {
      resolve(false);
      return;
    }

    const [salt, hash] = parts;
    crypto.pbkdf2(password, salt, iterations, 64, 'sha512', (err, derivedKey) => {
      if (err) reject(err);
      else resolve(hash === derivedKey.toString('hex'));
    });
  });
};

export const AuthController = {
  register: async (c) => {
    try {
      const { username, email, password } = c.get('parsedBody') || await c.req.json();
      if (!username || !email || !password) {
        return BaseResponse(c, 'Username, email, dan password wajib diisi.', 'badRequest');
      }

      // BUG-13 fix: sanitize username — alphanumeric + underscore only
      const sanitizedUsername = String(username).trim().replace(/[^a-zA-Z0-9_]/g, '');
      const sanitizedEmail = String(email).trim().toLowerCase();

      if (sanitizedUsername.length < 3 || password.length < 6) {
        return BaseResponse(c, 'Username minimal 3 karakter (hanya huruf, angka, underscore), password minimal 6 karakter.', 'badRequest');
      }

      const existingUsername = await GetUserByUsername(sanitizedUsername);
      if (existingUsername) {
        return BaseResponse(c, 'Username sudah terdaftar.', 'badRequest');
      }

      const existingEmail = await GetUserByEmail(sanitizedEmail);
      if (existingEmail) {
        return BaseResponse(c, 'Email sudah terdaftar.', 'badRequest');
      }

      const passwordHash = await HashPassword(password);

      // Generate 24-hour email verification token BEFORE DB call
      const token = crypto.randomBytes(32).toString('hex');
      const expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      // Atomic registration: creates user AND sets verification token in one operation.
      // Eliminates the partial-failure race condition between separate CreateUser + SetEmailVerificationToken calls.
      const { userId } = await CreateUserWithVerification({
        username: sanitizedUsername,
        email: sanitizedEmail,
        passwordHash,
        token,
        expires,
      });

      log.info(`User registered atomically: id=${userId} username=${sanitizedUsername}`);

      // Send verification email (non-blocking — registration succeeds even if email fails)
      sendVerificationEmail({ email: sanitizedEmail, username: sanitizedUsername, token })
        .catch(err => log.error(`Verification email send failed for ${sanitizedUsername}: ${err.message}`));

      return BaseResponse(
        c,
        'Registrasi berhasil! Cek email Gmail Anda untuk memverifikasi akun sebelum login.',
        'success'
      );
    } catch (err) {
      log.error(`Register error for user attempt: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat registrasi.', 'internalServerError');
    }
  },

  login: async (c) => {
    try {
      const { username, password } = await c.req.json();
      if (!username || !password) {
        return BaseResponse(c, 'Username/Email dan password wajib diisi.', 'badRequest');
      }

      const isEmail = username.includes('@');
      const user = isEmail
        ? await GetUserByEmail(username.trim().toLowerCase())
        : await GetUserByUsername(username);

      const passwordMatch = user ? await VerifyPassword(password, user.password_hash) : false;
      if (!user || !passwordMatch) {
        return BaseResponse(c, 'Username/Email atau password salah.', 'badRequest');
      }

      // Block login if email not yet verified (skip for owner account)
      if (!user.email_verified && user.username !== 'owner') {
        return BaseResponse(
          c,
          'Email Anda belum diverifikasi. Cek kotak masuk Gmail Anda dan klik link verifikasi yang kami kirimkan saat registrasi.',
          'forbidden'
        );
      }

      const token = await sign(
        {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
          exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24, // 24 hours
        },
        JWT_SECRET
      );

      const cookieMaxAge = 60 * 60 * 24;
      setCookie(c, 'token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'Strict',
        path: '/',
        maxAge: cookieMaxAge,
      });

      const result = {
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
          email_verified: !!user.email_verified,
          telegram_chat_id: user.telegram_chat_id,
          api_key: user.api_key,
          onboarding_completed: user.onboarding_completed ?? 0,
        },
      };

      return BaseResponse(c, 'Login berhasil.', 'success', result);
    } catch (err) {
      log.error(`Login error: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat login.', 'internalServerError');
    }
  },

  me: async (c) => {
    try {
      const user = c.get('user');
      const result = {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        email_verified: !!user.email_verified,
        telegram_chat_id: user.telegram_chat_id,
        api_key: user.api_key,
        onboarding_completed: user.onboarding_completed ?? 0,
      };
      return BaseResponse(c, 'Profil berhasil diambil.', 'success', result);
    } catch (err) {
      return BaseResponse(c, 'Terjadi kesalahan saat mengambil profil.', 'internalServerError');
    }
  },

  upgrade: async (c) => {
    try {
      const user = c.get('user');

      // Sandbox upgrade hanya boleh digunakan oleh akun 'owner' untuk testing.
      // User biasa harus menggunakan jalur pembayaran resmi via /api/payment/checkout.
      if (user.username !== 'owner') {
        return BaseResponse(
          c,
          'Akses ditolak. Silakan upgrade melalui halaman Pricing & Plans.',
          'forbidden'
        );
      }

      const { role } = await c.req.json();
      const validRoles = ['FREE', 'STARTER', 'PRO', 'ELITE'];
      if (!validRoles.includes(role)) {
        return BaseResponse(c, 'Role tidak valid.', 'badRequest');
      }

      await UpdateUserRole(user.id, role);
      
      let apiKey = user.api_key;
      if (role === 'ELITE' && !apiKey) {
        apiKey = 'qr_' + crypto.randomBytes(16).toString('hex');
        await UpdateUserApiKey(user.id, apiKey);
      } else if (role !== 'ELITE' && apiKey) {
        // Remove API key if downgraded
        await UpdateUserApiKey(user.id, null);
        apiKey = null;
      }

      return BaseResponse(c, `Berhasil mengubah peran ke ${role}.`, 'success', { role, api_key: apiKey });
    } catch (err) {
      log.error(`Upgrade role error for user ${c.get('user')?.username}: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat mengubah peran.', 'internalServerError');
    }
  },

  updateTelegramChatId: async (c) => {
    try {
      const user = c.get('user');
      const { telegram_chat_id } = await c.req.json();
      await UpdateUserTelegramChatId(user.id, telegram_chat_id || null);
      return BaseResponse(c, 'Telegram Chat ID berhasil diperbarui.', 'success', { telegram_chat_id });
    } catch (err) {
      return BaseResponse(c, 'Terjadi kesalahan saat memperbarui Telegram Chat ID.', 'internalServerError');
    }
  },

  generateApiKey: async (c) => {
    try {
      const user = c.get('user');
      if (user.role !== 'ELITE') {
        return BaseResponse(c, 'Fitur API Key hanya tersedia untuk tier ELITE.', 'forbidden');
      }
      const apiKey = 'qr_' + crypto.randomBytes(16).toString('hex');
      await UpdateUserApiKey(user.id, apiKey);
      return BaseResponse(c, 'API Key berhasil digenerate.', 'success', { api_key: apiKey });
    } catch (err) {
      return BaseResponse(c, 'Terjadi kesalahan saat generate API Key.', 'internalServerError');
    }
  },

  logClick: async (c) => {
    try {
      const user = c.get('user');
      const userId = user ? user.id : null;
      const { exchange, coin } = await c.req.json();
      await LogAffiliateClick(userId, exchange, coin);
      return c.json({ success: true });
    } catch (err) {
      return c.json({ success: false }, 500);
    }
  },

  completeOnboarding: async (c) => {
    try {
      const user = c.get('user');
      if (!user || !user.id) {
        return BaseResponse(c, 'Otorisasi diperlukan.', 'unauthorized');
      }
      await UpdateUserOnboardingCompleted(user.id, 1);
      return BaseResponse(c, 'Onboarding ditandai selesai.', 'success', { onboarding_completed: 1 });
    } catch (err) {
      return BaseResponse(c, 'Gagal memperbarui status onboarding.', 'internalServerError');
    }
  },

  /**
   * GET /api/auth/verify-email/:token
   * Validates the token, marks the user's email as verified,
   * then redirects the browser to the frontend with a query-param.
   */
  verifyEmail: async (c) => {
    const frontendUrl = process.env.NODE_ENV === 'production'
      ? (process.env.FRONTEND_URL_PROD || 'https://arbify-frontend.vercel.app')
      : (process.env.FRONTEND_URL_DEV  || 'http://localhost:5173');

    try {
      const token = c.req.param('token');
      const email = c.req.query('email');
      
      if (!token) {
        return c.redirect(`${frontendUrl}/?verified=invalid`);
      }

      const user = await GetUserByVerificationToken(token);
      if (!user) {
        // Double-click/prefetch resilience: check if user is already verified
        if (email) {
          const existingUser = await GetUserByEmail(email.trim().toLowerCase());
          if (existingUser && existingUser.email_verified) {
            log.info(`Email client prefetch or re-click detected. User ${existingUser.username} is already verified.`);
            return c.redirect(`${frontendUrl}/?verified=success&username=${encodeURIComponent(existingUser.username)}`);
          }
        }
        return c.redirect(`${frontendUrl}/?verified=invalid`);
      }

      // Check expiry
      const expires = new Date(user.email_verification_expires);
      if (Date.now() > expires.getTime()) {
        log.warn(`Expired verification token used by user ${user.username}`);
        return c.redirect(`${frontendUrl}/?verified=expired`);
      }

      // Mark verified
      await MarkEmailVerified(user.id);
      log.info(`Email verified for user ${user.username} (${user.email})`);

      return c.redirect(`${frontendUrl}/?verified=success&username=${encodeURIComponent(user.username)}`);
    } catch (err) {
      log.error(`verifyEmail error: ${err.message}`);
      return c.redirect(`${frontendUrl}/?verified=error`);
    }
  },

  /**
   * POST /api/auth/logout
   * Server-side token revocation. Adds the current token to the blacklist
   * so it cannot be reused even if the client still holds it.
   */
  logout: async (c) => {
    try {
      const token = c.get('token');
      const payload = c.get('tokenPayload');
      if (token && payload?.exp) {
        await BlacklistToken(token, payload.exp);
        log.info(`Token blacklisted for user ${c.get('user')?.username} (exp: ${payload.exp})`);
      }
      deleteCookie(c, 'token', { path: '/' });
      return BaseResponse(c, 'Logout berhasil. Sesi Anda telah diakhiri.', 'success');
    } catch (err) {
      log.error(`Logout error: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat logout.', 'internalServerError');
    }
  },
};
