import crypto from 'crypto';
import { sign } from 'hono/jwt';
import { CreateUser, GetUserByUsername, UpdateUserRole, UpdateUserTelegramChatId, UpdateUserApiKey, LogAffiliateClick, UpdateUserOnboardingCompleted } from '../service/dbService.js';
import { BaseResponse } from '../helper/baseResponse.js';

const JWT_SECRET = process.env.JWT_SECRET || 'qrypto-jwt-super-secret-key-12345!';

/**
 * Hash password securely using Node.js native crypto pbkdf2
 */
export const HashPassword = (password) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
};

/**
 * Verify password matching
 */
export const VerifyPassword = (password, storedHash) => {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, hash] = storedHash.split(':');
  const checkHash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return hash === checkHash;
};

export const AuthController = {
  register: async (c) => {
    try {
      const { username, password } = await c.req.json();
      if (!username || !password) {
        return BaseResponse(c, 'Username dan password wajib diisi.', 'badRequest');
      }

      if (username.length < 3 || password.length < 6) {
        return BaseResponse(c, 'Username minimal 3 karakter, password minimal 6 karakter.', 'badRequest');
      }

      const existing = await GetUserByUsername(username);
      if (existing) {
        return BaseResponse(c, 'Username sudah terdaftar.', 'badRequest');
      }

      const passwordHash = HashPassword(password);
      await CreateUser(username, passwordHash, 'FREE');

      return BaseResponse(c, 'Registrasi berhasil. Silakan login.', 'success');
    } catch (err) {
      return BaseResponse(c, 'Terjadi kesalahan saat registrasi.', 'internalServerError');
    }
  },

  login: async (c) => {
    try {
      const { username, password } = await c.req.json();
      if (!username || !password) {
        return BaseResponse(c, 'Username dan password wajib diisi.', 'badRequest');
      }

      const user = await GetUserByUsername(username);
      if (!user || !VerifyPassword(password, user.password_hash)) {
        return BaseResponse(c, 'Username atau password salah.', 'badRequest');
      }

      const token = await sign(
        {
          id: user.id,
          username: user.username,
          role: user.role,
          exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24, // 24 hours
        },
        JWT_SECRET
      );

      const result = {
        token,
        user: {
          id: user.id,
          username: user.username,
          role: user.role,
          telegram_chat_id: user.telegram_chat_id,
          api_key: user.api_key,
          onboarding_completed: user.onboarding_completed ?? 0,
        },
      };

      return BaseResponse(c, 'Login berhasil.', 'success', result);
    } catch (err) {
      return BaseResponse(c, 'Terjadi kesalahan saat login.', 'internalServerError');
    }
  },

  me: async (c) => {
    try {
      const user = c.get('user');
      const result = {
        id: user.id,
        username: user.username,
        role: user.role,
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
};
