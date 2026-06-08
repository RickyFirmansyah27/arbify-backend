import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { setupTestDb, seedTestDb, closeTestDb } from '../helper/dbHelper.js';
import { setupExchangeMock } from '../helper/exchangeMock.js';
import { requestApp, authenticatedRequest } from '../helper/httpHelper.js';

describe('Payment API Endpoints Tests', () => {
  before(async () => {
    await setupTestDb();
    await seedTestDb();
    setupExchangeMock();
  });

  after(async () => {
    await closeTestDb();
  });

  it('should create checkout session successfully', async () => {
    const user = { id: 2, username: 'free_user', email: 'free@gmail.com', role: 'FREE' };
    
    // Mock global fetch for Midtrans or DOKU checkout creation
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        token: 'snap-token-12345',
        redirect_url: 'https://app.sandbox.midtrans.com/snap/v1/redirect-url'
      })
    });

    const res = await authenticatedRequest('POST', '/api/payment/checkout', user, {
      tier: 'STARTER',
      gateway: 'midtrans'
    });
    
    globalThis.fetch = originalFetch;
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.snap_token);
  });

  it('should accept Midtrans notification webhook successfully', async () => {
    const payload = {
      order_id: 'ORDER-12345',
      status_code: '200',
      gross_amount: '150000.00',
      signature_key: 'mockedsigkey',
      transaction_status: 'settlement'
    };
    
    const res = await requestApp('POST', '/api/payment/midtrans-notify', payload);
    assert.equal(res.status, 200);
  });

  it('should accept DOKU notification webhook successfully', async () => {
    const payload = {
      order: {
        invoice_number: 'ORDER-54321',
        amount: 150000
      },
      transaction: {
        status: 'SUCCESS'
      }
    };
    
    const res = await requestApp('POST', '/api/payment/doku-notify', payload, {
      'Client-Id': 'mockclient',
      'Request-Id': 'req-123',
      'Request-Timestamp': new Date().toISOString(),
      'Signature': 'HMACSHA256=mocked'
    });
    assert.equal(res.status, 200);
  });
});
