import { verify } from 'hono/jwt';
import { getCookie } from 'hono/cookie';
import { BaseResponse } from '../../helper/baseResponse.js';
import { GetUserById } from '../../service/dbService.js';
import { JWT_SECRET } from '../config/authConfig.js';
import { IsTokenBlacklisted } from '../../service/tokenBlacklist.js';

const extractToken = (c) => {
  const cookieToken = getCookie(c, 'token');
  if (cookieToken) {
    return cookieToken;
  }

  const authHeader = c.req.header('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }

  return null;
};

const findUser = async (token) => {
  if (!token) {
    return { user: null, payload: null };
  }

  if (await IsTokenBlacklisted(token)) {
    return { user: null, payload: null };
  }

  try {
    const payload = await verify(token, JWT_SECRET, 'HS256');
    if (!payload || !payload.id) {
      return { user: null, payload: null };
    }

    const user = await GetUserById(payload.id);
    if (!user) {
      return { user: null, payload: null };
    }

    return { user, payload };
  } catch {
    return { user: null, payload: null };
  }
};

export const requireAuth = async (c, next) => {
  const token = extractToken(c);
  if (!token) {
    return BaseResponse(c, 'Otorisasi diperlukan. Silakan login terlebih dahulu.', 'unauthorized');
  }

  const { user, payload } = await findUser(token);
  if (!user) {
    return BaseResponse(c, 'Sesi Anda telah diakhiri atau tidak valid. Silakan login kembali.', 'unauthorized');
  }

  c.set('user', user);
  c.set('token', token);
  c.set('tokenPayload', payload);
  await next();
};

export const optionalAuth = async (c, next) => {
  const token = extractToken(c);

  if (!token) {
    c.set('user', { id: null, username: 'guest', role: 'FREE' });
    return await next();
  }

  const { user, payload } = await findUser(token);
  if (user) {
    c.set('user', user);
    c.set('token', token);
    c.set('tokenPayload', payload);
    return await next();
  }

  c.set('user', { id: null, username: 'guest', role: 'FREE' });
  await next();
};
