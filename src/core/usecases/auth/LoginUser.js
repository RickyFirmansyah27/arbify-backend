import { sign } from 'hono/jwt';
import { JWT_SECRET } from '../../../infrastructure/config/authConfig.js';
import { GetUserByUsername, GetUserByEmail, UpdatePasswordHash } from '../../../infrastructure/database/dbService.js';
import { VerifyPassword, HashPassword } from './cryptoHelper.js';
import { ValidationError, ForbiddenError } from '../../../shared/utils/customErrors.js';

export const LoginUser = async ({ username, password }) => {
  if (!username) {
    throw new ValidationError('Username/Email dan password wajib diisi.');
  }
  if (!password) {
    throw new ValidationError('Username/Email dan password wajib diisi.');
  }

  const isEmail = username.includes('@');
  const user = isEmail
    ? await GetUserByEmail(username.trim().toLowerCase())
    : await GetUserByUsername(username);

  const passwordMatch = user ? await VerifyPassword(password, user.password_hash) : false;
  if (!user) {
    throw new ValidationError('Username/Email atau password salah.');
  }
  if (!passwordMatch) {
    throw new ValidationError('Username/Email atau password salah.');
  }

  // Auto-upgrade V1 hash to V2 on successful login
  if (user.password_hash && !user.password_hash.startsWith('v2:')) {
    const newHash = await HashPassword(password);
    await UpdatePasswordHash(user.id, newHash);
  }

  if (!user.email_verified) {
    if (user.username !== 'owner') {
      throw new ForbiddenError('Email Anda belum diverifikasi. Cek kotak masuk Gmail Anda dan klik link verifikasi yang kami kirimkan saat registrasi.');
    }
  }

  const token = await sign(
    {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
    },
    JWT_SECRET
  );

  return {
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
};
