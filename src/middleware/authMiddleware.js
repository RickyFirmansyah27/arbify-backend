import { verify } from 'hono/jwt';
import { BaseResponse } from '../helper/baseResponse.js';
import { GetUserById } from '../service/dbService.js';
import { JWT_SECRET } from '../config/authConfig.js';
import { IsTokenBlacklisted } from '../service/tokenBlacklist.js';

/**
 * Middleware to enforce authentication via Bearer token
 */
export const requireAuth = async (c, next) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return BaseResponse(c, 'Otorisasi diperlukan. Silakan login terlebih dahulu.', 'unauthorized');
  }

  const token = authHeader.substring(7);

  // Check if token has been server-side revoked (logout)
  if (IsTokenBlacklisted(token)) {
    return BaseResponse(c, 'Sesi Anda telah diakhiri. Silakan login kembali.', 'unauthorized');
  }

  try {
    const payload = await verify(token, JWT_SECRET, 'HS256');
    if (!payload || !payload.id) {
      return BaseResponse(c, 'Token otorisasi tidak valid.', 'unauthorized');
    }

    const user = await GetUserById(payload.id);
    if (!user) {
      return BaseResponse(c, 'Pengguna tidak ditemukan.', 'unauthorized');
    }

    // Set user and raw token on context (token needed for logout)
    c.set('user', user);
    c.set('token', token);
    c.set('tokenPayload', payload);
    await next();
  } catch (err) {
    return BaseResponse(c, 'Sesi Anda telah kedaluwarsa atau tidak valid. Silakan login kembali.', 'unauthorized');
  }
};

/**
 * Optional authentication middleware.
 * Identifies the user from Authorization header only — does NOT accept token in query params
 * (query param tokens are unsafe: leaked via server logs and referrer headers).
 */
export const optionalAuth = async (c, next) => {
  const authHeader = c.req.header('Authorization');
  const token = (authHeader && authHeader.startsWith('Bearer '))
    ? authHeader.substring(7)
    : null;

  if (!token) {
    c.set('user', { id: null, username: 'guest', role: 'FREE' });
    return await next();
  }

  // Check blacklist
  if (IsTokenBlacklisted(token)) {
    c.set('user', { id: null, username: 'guest', role: 'FREE' });
    return await next();
  }

  try {
    const payload = await verify(token, JWT_SECRET, 'HS256');
    if (payload && payload.id) {
      const user = await GetUserById(payload.id);
      if (user) {
        c.set('user', user);
        c.set('token', token);
        c.set('tokenPayload', payload);
        return await next();
      }
    }
  } catch (err) {
    // Continue silently as guest on invalid/expired token
  }

  c.set('user', { id: null, username: 'guest', role: 'FREE' });
  await next();
};
