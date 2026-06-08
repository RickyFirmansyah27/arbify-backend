import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { setupTestDb, seedTestDb, closeTestDb } from '../helper/dbHelper.js';
import { setupExchangeMock } from '../helper/exchangeMock.js';
import { requestApp } from '../helper/httpHelper.js';

describe('Arbitrage API Endpoints Tests', () => {
  before(async () => {
    await setupTestDb();
    await seedTestDb();
    setupExchangeMock();
  });

  after(async () => {
    await closeTestDb();
  });

  it('should return arbitrage matrix successfully', async () => {
    const res = await requestApp('GET', '/api/arbitrage/matrix?coin=btc');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data);
  });

  it('should return arbitrage opportunities successfully', async () => {
    const res = await requestApp('GET', '/api/arbitrage/opportunities');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
  });
});
