import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { setupTestDb, seedTestDb, closeTestDb, getTestDbClient } from '../helper/dbHelper.js';
import { setupExchangeMock } from '../helper/exchangeMock.js';
import { requestApp } from '../helper/httpHelper.js';

describe('Auth API Endpoints Tests', () => {
  before(async () => {
    await setupTestDb();
    await seedTestDb();
    setupExchangeMock();
  });

  after(async () => {
    await closeTestDb();
  });

  it('should register a new user successfully', async () => {
    const res = await requestApp('POST', '/api/auth/register', {
      username: 'newuser',
      email: 'newuser@gmail.com',
      password: 'password123'
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.message.includes('Registrasi berhasil'));
  });

  it('should reject duplicate username registration', async () => {
    const res = await requestApp('POST', '/api/auth/register', {
      username: 'owner',
      email: 'owner2@gmail.com',
      password: 'password123'
    });
    const body = await res.json();
    assert.equal(body.success, false);
    assert.ok(body.error.includes('sudah terdaftar'));
  });

  it('should reject registration with invalid email domain', async () => {
    const res = await requestApp('POST', '/api/auth/register', {
      username: 'newuser2',
      email: 'newuser2@yahoo.com',
      password: 'password123'
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
  });

  it('should login with valid credentials', async () => {
    const client = getTestDbClient();
    const userRes = await client.execute({
      sql: "UPDATE users SET password_hash = ? WHERE username = ?",
      args: ['v2:salt:mockpasswordhash', 'free_user']
    });
    if (!userRes) await seedTestDb();

    const res = await requestApp('POST', '/api/auth/login', {
      username: 'free_user',
      password: 'password123'
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.token || body.data.user);
  });

  it('should reject login with wrong password', async () => {
    const res = await requestApp('POST', '/api/auth/login', {
      username: 'free_user',
      password: 'wrongpassword'
    });
    const body = await res.json();
    assert.equal(body.success, false);
  });

  it('should return user profile with valid token', async () => {
    const res = await requestApp('POST', '/api/auth/login', {
      username: 'owner',
      password: 'password123'
    });
    const loginBody = await res.json();
    const token = loginBody.data?.token;

    const profileRes = await requestApp('GET', '/api/auth/me', null, {
      'Cookie': `token=${token}`
    });
    assert.equal(profileRes.status, 200);
    const profileBody = await profileRes.json();
    assert.ok(profileBody.data?.username);
    assert.equal(profileBody.data.username, 'owner');
  });

  it('should reject unauthenticated requests to /api/auth/me', async () => {
    const res = await requestApp('GET', '/api/auth/me');
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.equal(body.success, false);
  });
});
