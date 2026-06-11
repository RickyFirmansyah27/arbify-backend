import { GetUserByResetToken, UpdatePasswordHash, ClearPasswordResetToken } from '../../../infrastructure/database/dbService.js';
import { HashPassword } from './cryptoHelper.js';
import { ValidationError, NotFoundError } from '../../../shared/utils/customErrors.js';

export const ResetPassword = async ({ token, newPassword }) => {
  if (!token) {
    throw new ValidationError('Token reset password diperlukan.');
  }
  if (!newPassword || newPassword.length < 6) {
    throw new ValidationError('Password baru minimal harus memiliki 6 karakter.');
  }

  const user = await GetUserByResetToken(token);
  if (!user) {
    throw new NotFoundError('Token reset password tidak valid atau sudah digunakan.');
  }

  // Check token expiration
  const now = new Date();
  const expires = new Date(user.password_reset_expires);
  if (now > expires) {
    await ClearPasswordResetToken(user.id);
    throw new ValidationError('Token reset password telah kedaluwarsa. Silakan ajukan ulang.');
  }

  // Hash new password and save to database
  const passwordHash = await HashPassword(newPassword);
  await UpdatePasswordHash(user.id, passwordHash);

  // Clear reset token fields
  await ClearPasswordResetToken(user.id);

  return { success: true };
};
