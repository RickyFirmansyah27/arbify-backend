import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { setupTestDb, seedTestDb, closeTestDb } from '../helper/dbHelper.js';
import { setupExchangeMock } from '../helper/exchangeMock.js';
import { requestApp, authenticatedRequest } from '../helper/httpHelper.js';

describe('Market & Health API Endpoints Tests', () => {
  before(async () => {
    await setupTestDb();
    await seedTestDb();
    setupExchangeMock();
  });

  after(async () => {
    await closeTestDb();
  });

  it('should return UP for /api/health', async () => {
    const res = await requestApp('GET', '/api/health');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'UP');
    assert.equal(body.database, 'ONLINE');
    assert.ok(body.redis === 'ONLINE' || body.redis === 'OFFLINE');
  });

  it('should return market data from /api/market/data', async () => {
    const res = await requestApp('GET', '/api/market/data');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data);
  });

  it('should return health checks from /api/market/health', async () => {
    const res = await requestApp('GET', '/api/market/health');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data);
  });

  it('should return leaderboard routes /api/market/leaderboard', async () => {
    const res = await requestApp('GET', '/api/market/leaderboard');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
  });

  it('should return exchange rate /api/market/rate', async () => {
    const res = await requestApp('GET', '/api/market/rate');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.usdIdrRate, 16200);
  });

  it('should return withdrawal fees /api/market/fees', async () => {
    const res = await requestApp('GET', '/api/market/fees');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
  });

  it('should return best-time analytics for /api/market/best-time', async () => {
    const res = await requestApp('GET', '/api/market/best-time?symbol=btc');
    assert.equal(res.status, 200);
  });

  it('should handle PRO tier route /api/market/allocator', async () => {
    const user = { id: 3, username: 'pro_user', email: 'pro@gmail.com', role: 'PRO' };
    const res = await authenticatedRequest('GET', '/api/market/allocator?capital=10000000', user);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
  });
});
