import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { setupTestDb, seedTestDb, getTestDbClient, closeTestDb } from './helper/dbHelper.js';
import { setupExchangeMock } from './helper/exchangeMock.js';
import { requestApp } from './helper/httpHelper.js';
import { tokocryptoClient, binanceClient } from '../src/infrastructure/config/axiosClient.js';

describe('Test Infrastructure Setup Verification', () => {
  before(async () => {
    // Setup and seed test database
    await setupTestDb();
    await seedTestDb();
    // Setup exchange API mocks
    setupExchangeMock();
  });

  after(async () => {
    await closeTestDb();
  });

  it('should load test environment variables', () => {
    assert.equal(process.env.NODE_ENV, 'test');
    assert.equal(process.env.PORT, '8081');
    assert.equal(process.env.TURSO_DATABASE_URL, 'file:test.db');
  });

  it('should successfully query the seeded test database', async () => {
    const client = getTestDbClient();
    const result = await client.execute('SELECT * FROM users');
    assert.ok(result.rows.length >= 3, `Expected at least 3 users, got ${result.rows.length}`);
    const usernames = result.rows.map(r => r.username);
    assert.ok(usernames.includes('owner'));
    assert.ok(usernames.includes('free_user'));
    assert.ok(usernames.includes('pro_user'));
  });

  it('should intercept exchange HTTP requests with mock data', async () => {
    const res = await tokocryptoClient.get('/api/v3/ticker/bookTicker');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.data));
    assert.ok(res.data.length > 0);
    const btcTicker = res.data.find(item => item.symbol === 'BTCUSDT');
    assert.ok(btcTicker);
    assert.equal(btcTicker.bidPrice, '59998');

    const bRes = await binanceClient.get('/klines?symbol=BTCUSDT');
    assert.equal(bRes.status, 200);
    assert.ok(Array.isArray(bRes.data));
  });

  it('should handle Hono request via requestApp helper', async () => {
    const res = await requestApp('GET', '/api/health');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'UP');
  });
});
