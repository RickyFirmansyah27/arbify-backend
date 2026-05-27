/**
 * @fileoverview Centralized authentication configuration.
 *
 * Single source of truth for JWT_SECRET to avoid duplication between
 * authController.js and authMiddleware.js.
 *
 * ⚠️  SECURITY: Always set JWT_SECRET via environment variable in production.
 *     The fallback string below is intentionally weak to trigger warnings.
 *     Server will log a critical warning if this fallback is active.
 */
import 'dotenv/config';

const FALLBACK_SECRET = 'qrypto-jwt-super-secret-key-12345!';

if (!process.env.JWT_SECRET) {
  // Log already emitted in index.js; this ensures anyone importing authConfig
  // also sees the warning in test/debug contexts.
  console.warn('[SECURITY] JWT_SECRET env var is NOT set — using insecure fallback!');
}

/** JWT signing secret. Must be set via JWT_SECRET env var in production. */
export const JWT_SECRET = process.env.JWT_SECRET || FALLBACK_SECRET;

/** PBKDF2 hash version identifiers */
export const HASH_VERSION = {
  /** Legacy: 1,000 iterations sha512 — format: `salt:hash` */
  V1: 1,
  /** Current: 310,000 iterations sha512 — format: `v2:salt:hash` */
  V2: 2,
};
