import { setCookie, deleteCookie } from 'hono/cookie';
import { BaseResponse } from '../../shared/utils/baseResponse.js';
import { RegisterUser } from '../../core/usecases/auth/RegisterUser.js';
import { LoginUser } from '../../core/usecases/auth/LoginUser.js';
import { UpgradeUserRole } from '../../core/usecases/auth/UpgradeUserRole.js';
import { UpdateTelegramChatId } from '../../core/usecases/auth/UpdateTelegramChatId.js';
import { GenerateApiKey } from '../../core/usecases/auth/GenerateApiKey.js';
import { LogAffiliateClick } from '../../core/usecases/auth/LogAffiliateClick.js';
import { CompleteOnboarding } from '../../core/usecases/auth/CompleteOnboarding.js';
import { VerifyEmail } from '../../core/usecases/auth/VerifyEmail.js';
import { LogoutUser } from '../../core/usecases/auth/LogoutUser.js';
import { ForgotPassword } from '../../core/usecases/auth/ForgotPassword.js';
import { ResetPassword } from '../../core/usecases/auth/ResetPassword.js';

export const AuthController = {
  register: async (c) => {
    const { username, email, password } = c.get('parsedBody') || await c.req.json();
    const result = await RegisterUser({ username, email, password });
    return BaseResponse(
      c,
      result,
      'Registrasi berhasil! Cek email Gmail Anda untuk memverifikasi akun sebelum login.'
    );
  },

  login: async (c) => {
    const { username, password } = await c.req.json();
    const result = await LoginUser({ username, password });
    setCookie(c, 'token', result.token, {
      httpOnly: true,
      secure: true,
      sameSite: 'None',
      path: '/',
      maxAge: 60 * 60 * 24,
    });
    return BaseResponse(c, { user: result.user }, 'Login berhasil.');
  },

  me: async (c) => {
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
    return BaseResponse(c, result, 'Profil berhasil diambil.');
  },

  upgrade: async (c) => {
    const user = c.get('user');
    const { role } = await c.req.json();
    const result = await UpgradeUserRole({ user, role });
    return BaseResponse(c, result, `Berhasil mengubah peran ke ${result.role}.`);
  },

  updateTelegramChatId: async (c) => {
    const user = c.get('user');
    const { telegram_chat_id } = await c.req.json();
    const result = await UpdateTelegramChatId({ userId: user.id, telegram_chat_id });
    return BaseResponse(c, result, 'Telegram Chat ID berhasil diperbarui.');
  },

  generateApiKey: async (c) => {
    const user = c.get('user');
    const result = await GenerateApiKey({ userId: user.id, userRole: user.role });
    return BaseResponse(c, result, 'API Key berhasil digenerate.');
  },

  logClick: async (c) => {
    const user = c.get('user');
    const userId = user ? user.id : null;
    const { exchange, coin } = await c.req.json();
    const result = await LogAffiliateClick({ userId, exchange, coin });
    return c.json(result);
  },

  completeOnboarding: async (c) => {
    const user = c.get('user');
    const userId = user ? user.id : null;
    const result = await CompleteOnboarding({ userId });
    return BaseResponse(c, result, 'Onboarding ditandai selesai.');
  },

  verifyEmail: async (c) => {
    try {
      const token = c.req.param('token');
      const email = c.req.query('email');
      const result = await VerifyEmail({ token, email });
      return c.redirect(result.redirect);
    } catch {
      const frontendUrl = process.env.NODE_ENV === 'production'
        ? (process.env.FRONTEND_URL_PROD || 'https://arbify-frontend.vercel.app')
        : (process.env.FRONTEND_URL_DEV || 'http://localhost:5173');
      return c.redirect(`${frontendUrl}/?verified=error`);
    }
  },

  logout: async (c) => {
    const token = c.get('token');
    const payload = c.get('tokenPayload');
    await LogoutUser({ token, tokenPayload: payload });
    deleteCookie(c, 'token', { path: '/' });
    return BaseResponse(c, null, 'Logout berhasil. Sesi Anda telah diakhiri.');
  },

  forgotPassword: async (c) => {
    const { email } = await c.req.json();
    await ForgotPassword({ email });
    return BaseResponse(c, null, 'Email instruksi atur ulang password telah dikirim.');
  },

  resetPassword: async (c) => {
    const { token, password } = await c.req.json();
    await ResetPassword({ token, newPassword: password });
    return BaseResponse(c, null, 'Password berhasil diperbarui. Silakan login kembali dengan password baru Anda.');
  },
};
