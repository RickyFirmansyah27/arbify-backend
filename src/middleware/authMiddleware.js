import { verify } from 'hono/jwt';
import { BaseResponse } from '../helper/baseResponse.js';
import { GetUserById } from '../service/dbService.js';
import { JWT_SECRET } from '../config/authConfig.js';

/**
 * Middleware to enforce authentication via Bearer token
 */
export const requireAuth = async (c, next) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return BaseResponse(c, 'Otorisasi diperlukan. Silakan login terlebih dahulu.', 'unauthorized');
  }

  const token = authHeader.substring(7);
  try {
    const payload = await verify(token, JWT_SECRET, 'HS256');
    if (!payload || !payload.id) {
      return BaseResponse(c, 'Token otorisasi tidak valid.', 'unauthorized');
    }

    const user = await GetUserById(payload.id);
    if (!user) {
      return BaseResponse(c, 'Pengguna tidak ditemukan.', 'unauthorized');
    }

    // Set user on context
    c.set('user', user);
    await next();
  } catch (err) {
    return BaseResponse(c, 'Sesi Anda telah kedaluwarsa atau tidak valid. Silakan login kembali.', 'unauthorized');
  }
};

/**
 * Optional authentication middleware that identifies the user if token is present,
 * but falls back to role FREE if missing or invalid.
 */
export const optionalAuth = async (c, next) => {
  const authHeader = c.req.header('Authorization');
  const token = (authHeader && authHeader.startsWith('Bearer '))
    ? authHeader.substring(7)
    : c.req.query('token');

  if (!token) {
    c.set('user', { id: null, username: 'guest', role: 'FREE' });
    return await next();
  }

  try {
    const payload = await verify(token, JWT_SECRET, 'HS256');
    if (payload && payload.id) {
      const user = await GetUserById(payload.id);
      if (user) {
        c.set('user', user);
        return await next();
      }
    }
  } catch (err) {
    // Continue silently as guest on invalid/expired token
  }

  c.set('user', { id: null, username: 'guest', role: 'FREE' });
  await next();
};
