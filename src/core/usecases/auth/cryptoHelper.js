import crypto from 'crypto';
import { HASH_VERSION } from '../../../infrastructure/config/authConfig.js';

const PBKDF2_ITERATIONS_V2 = 310000;
const PBKDF2_ITERATIONS_V1 = 1000;

export const HashPassword = (password) => {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.pbkdf2(password, salt, PBKDF2_ITERATIONS_V2, 64, 'sha512', (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`v${HASH_VERSION.V2}:${salt}:${derivedKey.toString('hex')}`);
    });
  });
};

export const VerifyPassword = (password, storedHash) => {
  return new Promise((resolve, reject) => {
    if (!storedHash) {
      resolve(false);
      return;
    }
    if (!storedHash.includes(':')) {
      resolve(false);
      return;
    }

    const isV2 = storedHash.startsWith('v2:');
    const iterations = isV2 ? PBKDF2_ITERATIONS_V2 : PBKDF2_ITERATIONS_V1;
    const parts = isV2 ? storedHash.split(':').slice(1) : storedHash.split(':');

    if (parts.length < 2) {
      resolve(false);
      return;
    }

    const salt = parts[0];
    const hash = parts[1];
    crypto.pbkdf2(password, salt, iterations, 64, 'sha512', (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      const hashBuffer = Buffer.from(hash, 'hex');
      if (hashBuffer.length !== derivedKey.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(hashBuffer, derivedKey));
    });
  });
};
