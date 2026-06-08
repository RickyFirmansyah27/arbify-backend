import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import * as midtransService from '../../src/service/midtransService.js';
import * as dokuService from '../../src/service/dokuService.js';

describe('Payment Service Tests', () => {
  let originalFetch;

  before(() => {
    originalFetch = globalThis.fetch;
  });

  after(() => {
    globalThis.fetch = originalFetch;
  });

  describe('Midtrans Service', () => {
    it('should create Midtrans transaction successfully', async () => {
      globalThis.fetch = async (url, options) => {
        assert.ok(url.includes('/transactions'));
        assert.equal(options.method, 'POST');
        const body = JSON.parse(options.body);
        assert.equal(body.transaction_details.order_id, 'ORDER-123');
        assert.equal(body.transaction_details.gross_amount, 150000);

        return {
          ok: true,
          status: 200,
          json: async () => ({
            token: 'snap-token-12345',
            redirect_url: 'https://app.sandbox.midtrans.com/snap/v1/redirect-url'
          })
        };
      };

      const result = await midtransService.createMidtransTransaction({
        orderId: 'ORDER-123',
        amount: 150000,
        description: 'Starter Tier Upgrade',
        customer: { name: 'Test User', email: 'test@gmail.com' },
        frontendUrl: 'http://localhost:5173'
      });

      assert.equal(result.snap_token, 'snap-token-12345');
      assert.equal(result.redirect_url, 'https://app.sandbox.midtrans.com/snap/v1/redirect-url');
    });

    it('should verify Midtrans webhook signature correctly', () => {
      // Mock notification
      const notification = {
        order_id: 'ORDER-123',
        status_code: '200',
        gross_amount: '150000.00',
        signature_key: 'expected-sig-key'
      };

      // Since signature depends on server key, we can test with a mocked validation
      const isValid = midtransService.verifyMidtransWebhookSignature(notification);
      // It should be false since the signature_key is invalid for the mocked server key
      assert.equal(isValid, false);
    });

    it('should parse Midtrans transaction status correctly', () => {
      assert.equal(midtransService.parseMidtransTransactionStatus({ transaction_status: 'settlement' }), 'SUCCESS');
      assert.equal(midtransService.parseMidtransTransactionStatus({ transaction_status: 'capture', fraud_status: 'accept' }), 'SUCCESS');
      assert.equal(midtransService.parseMidtransTransactionStatus({ transaction_status: 'pending' }), 'PENDING');
      assert.equal(midtransService.parseMidtransTransactionStatus({ transaction_status: 'expire' }), 'EXPIRED');
      assert.equal(midtransService.parseMidtransTransactionStatus({ transaction_status: 'deny' }), 'FAILED');
    });
  });

  describe('DOKU Service', () => {
    it('should generate DOKU signature', () => {
      const signature = dokuService.generateDokuSignature(
        'req-123',
        '2026-06-08T10:00:00Z',
        '/checkout/v1/payment',
        { amount: 150000 }
      );
      assert.ok(signature.startsWith('HMACSHA256='));
    });

    it('should create DOKU checkout session successfully', async () => {
      globalThis.fetch = async (url, options) => {
        assert.ok(url.includes('/checkout/v1/payment'));
        assert.equal(options.method, 'POST');
        assert.ok(options.headers['Client-Id']);
        assert.ok(options.headers['Signature']);

        return {
          ok: true,
          status: 200,
          json: async () => ({
            response: {
              payment: {
                url: 'https://checkout.doku.com/payment-page'
              }
            }
          })
        };
      };

      const result = await dokuService.createDokuCheckout({
        invoiceNumber: 'INV-123',
        amount: 150000,
        description: 'Starter Tier Upgrade',
        customer: { name: 'Test User', email: 'test@gmail.com' }
      });

      assert.equal(result.payment_url, 'https://checkout.doku.com/payment-page');
      assert.equal(result.invoice_number, 'INV-123');
    });

    it('should verify DOKU webhook signature correctly', () => {
      const headers = {
        'client-id': 'mock-id',
        'request-id': 'req-123',
        'request-timestamp': '2026-06-08T10:00:00Z',
        'signature': 'HMACSHA256=invalidsig'
      };
      const rawBody = JSON.stringify({ amount: 150000 });
      const isValid = dokuService.verifyDokuWebhookSignature(headers, rawBody);
      assert.equal(isValid, false);
    });
  });
});
