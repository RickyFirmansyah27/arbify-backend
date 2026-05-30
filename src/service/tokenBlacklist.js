/**
 * In-memory JWT token blacklist for server-side logout invalidation.
 * Stores the expiry time of each blacklisted token to auto-purge expired entries.
 *
 * Limitation: Restarting the server clears the blacklist (tokens become valid again until
 * their natural expiry). For persistent revocation across restarts, use Redis.
 * Current risk is acceptable for MVP: tokens expire in 24h anyway.
 */

const log = { info: (msg) => console.info(`[TokenBlacklist] ${msg}`) };

/** @type {Map<string, number>} token → expiry timestamp (ms) */
const blacklist = new Map();

// Cleanup expired tokens every 10 minutes to prevent memory leak
setInterval(() => {
  const now = Date.now();
  let purged = 0;
  for (const [token, exp] of blacklist.entries()) {
    if (now > exp) {
      blacklist.delete(token);
      purged++;
    }
  }
  if (purged > 0) {
    log.info(`Purged ${purged} expired tokens from blacklist. Active: ${blacklist.size}`);
  }
}, 10 * 60 * 1000);

/**
 * Blacklist a token. The expiry is taken from the JWT payload.
 * @param {string} token - Raw JWT token string
 * @param {number} exp - JWT exp claim (Unix seconds)
 */
export const BlacklistToken = (token, exp) => {
  const expiryMs = exp * 1000;
  blacklist.set(token, expiryMs);
};

/**
 * Check if a token has been revoked.
 * @param {string} token
 * @returns {boolean}
 */
export const IsTokenBlacklisted = (token) => {
  return blacklist.has(token);
};
