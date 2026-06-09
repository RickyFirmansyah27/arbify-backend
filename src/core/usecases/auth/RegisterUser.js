import crypto from 'crypto';
import { ValidationError } from '../../../shared/utils/customErrors.js';
import { GetUserByUsername, GetUserByEmail, CreateUserWithVerification } from '../../../infrastructure/database/dbService.js';
import { EmailGateway } from '../../../adapters/gateways/EmailGateway.js';
import { HashPassword } from './cryptoHelper.js';

export const RegisterUser = async ({ username, email, password }) => {
  if (!username) {
    throw new ValidationError('Username, email, dan password wajib diisi.');
  }
  if (!email) {
    throw new ValidationError('Username, email, dan password wajib diisi.');
  }
  if (!password) {
    throw new ValidationError('Username, email, dan password wajib diisi.');
  }

  const sanitizedUsername = String(username).trim().replace(/[^a-zA-Z0-9_]/g, '');
  const sanitizedEmail = String(email).trim().toLowerCase();

  if (sanitizedUsername.length < 3) {
    throw new ValidationError('Username minimal 3 karakter (hanya huruf, angka, underscore), password minimal 6 karakter.');
  }
  if (password.length < 6) {
    throw new ValidationError('Username minimal 3 karakter (hanya huruf, angka, underscore), password minimal 6 karakter.');
  }

  const existingUsername = await GetUserByUsername(sanitizedUsername);
  if (existingUsername) {
    throw new ValidationError('Username sudah terdaftar.');
  }

  const existingEmail = await GetUserByEmail(sanitizedEmail);
  if (existingEmail) {
    throw new ValidationError('Email sudah terdaftar.');
  }

  const passwordHash = await HashPassword(password);
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const { userId } = await CreateUserWithVerification({
    username: sanitizedUsername,
    email: sanitizedEmail,
    passwordHash,
    token,
    expires,
  });

  EmailGateway.sendVerificationEmail({ email: sanitizedEmail, username: sanitizedUsername, token })
    .catch(() => {});

  return { userId, username: sanitizedUsername, email: sanitizedEmail };
};
