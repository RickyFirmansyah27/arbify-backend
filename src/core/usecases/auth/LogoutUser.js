import { BlacklistToken } from '../../../service/tokenBlacklist.js';

export const LogoutUser = async ({ token, tokenPayload }) => {
  if (token) {
    if (tokenPayload?.exp) {
      await BlacklistToken(token, tokenPayload.exp);
    }
  }

  return { success: true };
};
