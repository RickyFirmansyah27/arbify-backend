import { setCookie, deleteCookie } from 'hono/cookie';
import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../infrastructure/logger/index.js';
import { RegisterUser } from '../core/usecases/auth/RegisterUser.js';
import { LoginUser } from '../core/usecases/auth/LoginUser.js';
import { UpgradeUserRole } from '../core/usecases/auth/UpgradeUserRole.js';
import { UpdateTelegramChatId } from '../core/usecases/auth/UpdateTelegramChatId.js';
import { GenerateApiKey } from '../core/usecases/auth/GenerateApiKey.js';
import { LogAffiliateClick } from '../core/usecases/auth/LogAffiliateClick.js';
import { CompleteOnboarding } from '../core/usecases/auth/CompleteOnboarding.js';
import { VerifyEmail } from '../core/usecases/auth/VerifyEmail.js';
import { LogoutUser } from '../core/usecases/auth/LogoutUser.js';

export { HashPassword, VerifyPassword } from '../core/usecases/auth/cryptoHelper.js';

const log = Logger.with('AuthController');

const handleUseCaseError = (c, err) => {
  if (err.statusCode === 400) {
    return BaseResponse(c, err.message, 'badRequest');
  }
  if (err.statusCode === 401) {
    return BaseResponse(c, err.message, 'unauthorized');
  }
  if (err.statusCode === 403) {
    return BaseResponse(c, err.message, 'forbidden');
  }
  if (err.statusCode === 404) {
    return BaseResponse(c, err.message, 'notFound');
  }
  return BaseResponse(c, err.message, 'internalServerError');
};

export const AuthController = {
  register: async (c) => {
    try {
      const { username, email, password } = c.get('parsedBody') || await c.req.json();
      const result = await RegisterUser({ username, email, password });
      return BaseResponse(
        c,
        'Registrasi berhasil! Cek email Gmail Anda untuk memverifikasi akun sebelum login.',
        'success',
        result
      );
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Register error: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat registrasi.', 'internalServerError');
    }
  },

  login: async (c) => {
    try {
      const { username, password } = await c.req.json();
      const result = await LoginUser({ username, password });

      setCookie(c, 'token', result.token, {
        httpOnly: true,
        secure: true,
        sameSite: 'None',
        path: '/',
        maxAge: 60 * 60 * 24,
      });

      return BaseResponse(c, 'Login berhasil.', 'success', { user: result.user });
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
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
      const { role } = await c.req.json();
      const result = await UpgradeUserRole({ user, role });
      return BaseResponse(c, `Berhasil mengubah peran ke ${result.role}.`, 'success', result);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Upgrade role error: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat mengubah peran.', 'internalServerError');
    }
  },

  updateTelegramChatId: async (c) => {
    try {
      const user = c.get('user');
      const { telegram_chat_id } = await c.req.json();
      const result = await UpdateTelegramChatId({ userId: user.id, telegram_chat_id });
      return BaseResponse(c, 'Telegram Chat ID berhasil diperbarui.', 'success', result);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      return BaseResponse(c, 'Terjadi kesalahan saat memperbarui Telegram Chat ID.', 'internalServerError');
    }
  },

  generateApiKey: async (c) => {
    try {
      const user = c.get('user');
      const result = await GenerateApiKey({ userId: user.id, userRole: user.role });
      return BaseResponse(c, 'API Key berhasil digenerate.', 'success', result);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      return BaseResponse(c, 'Terjadi kesalahan saat generate API Key.', 'internalServerError');
    }
  },

  logClick: async (c) => {
    try {
      const user = c.get('user');
      const userId = user ? user.id : null;
      const { exchange, coin } = await c.req.json();
      const result = await LogAffiliateClick({ userId, exchange, coin });
      return c.json(result);
    } catch (err) {
      return c.json({ success: false }, 500);
    }
  },

  completeOnboarding: async (c) => {
    try {
      const user = c.get('user');
      const userId = user ? user.id : null;
      const result = await CompleteOnboarding({ userId });
      return BaseResponse(c, 'Onboarding ditandai selesai.', 'success', result);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      return BaseResponse(c, 'Gagal memperbarui status onboarding.', 'internalServerError');
    }
  },

  verifyEmail: async (c) => {
    try {
      const token = c.req.param('token');
      const email = c.req.query('email');
      const result = await VerifyEmail({ token, email });
      return c.redirect(result.redirect);
    } catch (err) {
      const frontendUrl = process.env.NODE_ENV === 'production'
        ? (process.env.FRONTEND_URL_PROD || 'https://arbify-frontend.vercel.app')
        : (process.env.FRONTEND_URL_DEV || 'http://localhost:5173');
      return c.redirect(`${frontendUrl}/?verified=error`);
    }
  },

  logout: async (c) => {
    try {
      const token = c.get('token');
      const payload = c.get('tokenPayload');
      await LogoutUser({ token, tokenPayload: payload });
      deleteCookie(c, 'token', { path: '/' });
      return BaseResponse(c, 'Logout berhasil. Sesi Anda telah diakhiri.', 'success');
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Logout error: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat logout.', 'internalServerError');
    }
  },
};
