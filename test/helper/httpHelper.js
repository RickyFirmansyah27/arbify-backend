import { sign } from 'hono/jwt';
import { JWT_SECRET } from '../../src/infrastructure/config/authConfig.js';
import app from '../../src/index.js';

export const generateTestToken = async (user) => {
  return await sign(
    {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24, // 24 hours
    },
    JWT_SECRET
  );
};

export const requestApp = async (method, path, body = null, headers = {}) => {
  const reqHeaders = new Headers({
    'Content-Type': 'application/json',
    ...headers
  });

  const requestInit = {
    method,
    headers: reqHeaders,
  };

  if (body) {
    requestInit.body = JSON.stringify(body);
  }

  const req = new Request(`http://localhost${path}`, requestInit);
  return await app.request(req);
};

export const authenticatedRequest = async (method, path, user, body = null, headers = {}) => {
  const token = await generateTestToken(user);
  return await requestApp(method, path, body, {
    'Cookie': `token=${token}`,
    ...headers
  });
};
