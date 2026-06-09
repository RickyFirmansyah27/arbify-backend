import { GetUserByVerificationToken, GetUserByEmail, MarkEmailVerified } from '../../../infrastructure/database/dbService.js';
import { Logger } from '../../../infrastructure/logger/index.js';

const log = Logger.with('VerifyEmail');

export const VerifyEmail = async ({ token, email }) => {
  const frontendUrl = process.env.NODE_ENV === 'production'
    ? (process.env.FRONTEND_URL_PROD || 'https://arbify-frontend.vercel.app')
    : (process.env.FRONTEND_URL_DEV || 'http://localhost:5173');

  if (!token) {
    return { redirect: `${frontendUrl}/?verified=invalid` };
  }

  const user = await GetUserByVerificationToken(token);
  if (!user) {
    if (email) {
      const existingUser = await GetUserByEmail(email.trim().toLowerCase());
      if (existingUser) {
        if (existingUser.email_verified) {
          log.info(`Email client prefetch or re-click detected. User ${existingUser.username} is already verified.`);
          return { redirect: `${frontendUrl}/?verified=success&username=${encodeURIComponent(existingUser.username)}` };
        }
      }
    }
    return { redirect: `${frontendUrl}/?verified=invalid` };
  }

  const expires = new Date(user.email_verification_expires);
  if (Date.now() > expires.getTime()) {
    log.warn(`Expired verification token used by user ${user.username}`);
    return { redirect: `${frontendUrl}/?verified=expired` };
  }

  await MarkEmailVerified(user.id);
  log.info(`Email verified for user ${user.username} (${user.email})`);

  return { redirect: `${frontendUrl}/?verified=success&username=${encodeURIComponent(user.username)}` };
};
