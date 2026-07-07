import 'dotenv/config';

if (!process.env.JWT_SECRET) {
  throw new Error('[SECURITY] JWT_SECRET environment variable is required. Set JWT_SECRET before starting the server.');
}

export const JWT_SECRET = process.env.JWT_SECRET;

export const HASH_VERSION = {
  V1: 1,
  V2: 2,
};
