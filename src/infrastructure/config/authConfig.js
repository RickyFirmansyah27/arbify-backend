import 'dotenv/config';

const FALLBACK_SECRET = 'qrypto-jwt-super-secret-key-12345!';

if (!process.env.JWT_SECRET) {
  console.warn('[SECURITY] JWT_SECRET env var is NOT set — using insecure fallback!');
}

export const JWT_SECRET = process.env.JWT_SECRET || FALLBACK_SECRET;

export const HASH_VERSION = {
  V1: 1,
  V2: 2,
};
