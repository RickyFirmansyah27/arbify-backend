import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { setupTestDb, seedTestDb, closeTestDb } from '../helper/dbHelper.js';
import { HashPassword, VerifyPassword } from '../../src/core/usecases/auth/cryptoHelper.js';
import { BlacklistToken, IsTokenBlacklisted, getBlacklistSize } from '../../src/infrastructure/cache/tokenBlacklist.js';
import { generateTestToken } from '../helper/httpHelper.js';

describe('Auth Service Tests', () => {
  before(async () => {
    await setupTestDb();
    await seedTestDb();
  });

  after(async () => {
    await closeTestDb();
  });

  it('should securely hash and verify passwords', async () => {
    const password = 'mySecurePassword123';
    const hash = await HashPassword(password);
    assert.ok(hash.startsWith('v2:'));

    const isMatch = await VerifyPassword(password, hash);
    assert.equal(isMatch, true);

    const isFail = await VerifyPassword('wrongpassword', hash);
    assert.equal(isFail, false);
  });

  it('should manage token blacklist for logout revocation', async () => {
    const user = { id: 2, username: 'free_user', email: 'free@gmail.com', role: 'FREE' };
    const token = await generateTestToken(user);
    const exp = Math.floor(Date.now() / 1000) + 3600; // 1 hour expiry

    // Verify token is not blacklisted
    let isBlacklisted = await IsTokenBlacklisted(token);
    assert.equal(isBlacklisted, false);

    // Blacklist token
    await BlacklistToken(token, exp);

    // Verify token is blacklisted
    isBlacklisted = await IsTokenBlacklisted(token);
    assert.equal(isBlacklisted, true);
  });
});
