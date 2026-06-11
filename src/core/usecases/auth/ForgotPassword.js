import crypto from 'crypto';
import { GetUserByEmail, SetPasswordResetToken } from '../../../infrastructure/database/dbService.js';
import { EmailGateway } from '../../../adapters/gateways/EmailGateway.js';
import { NotFoundError } from '../../../shared/utils/customErrors.js';

export const ForgotPassword = async ({ email }) => {
  const user = await GetUserByEmail(email);
  if (!user) {
    throw new NotFoundError('Email tidak terdaftar di sistem.');
  }

  // Generate 32 bytes cryptographically secure hex token
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour expiry

  await SetPasswordResetToken(email, token, expiresAt);

  // Send the email containing the token link
  const emailResult = await EmailGateway.sendResetPasswordEmail({
    email,
    username: user.username,
    token
  });

  if (!emailResult.success) {
    throw new Error(`Gagal mengirim email reset password: ${emailResult.error}`);
  }

  return { success: true };
};
