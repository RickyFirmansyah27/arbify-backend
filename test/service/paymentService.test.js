import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { MidtransGateway } from '../../src/adapters/gateways/MidtransGateway.js';
import { DokuGateway } from '../../src/adapters/gateways/DokuGateway.js';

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

      const result = await MidtransGateway.createTransaction({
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

      const isValid = MidtransGateway.verifyWebhookSignature(notification);
      assert.equal(isValid, false);
    });

    it('should verify valid Midtrans webhook signature correctly', () => {
      // Mock notification with valid signature
      // MIDTRANS_SERVER_KEY is undefined in test env, so rawSignature = 'ORDER-123200150000.00'
      // sha512 of 'ORDER-123200150000.00' is:
      // 9857991950e95669389f4b005126804821a829e00049479b19597148569805908b615174577884d50989047242858858b7389827011985908b615174577884d5 (wait, let's just calculate it dynamically)
      import crypto from 'crypto';
      const rawSignature = 'ORDER-123200150000.00';
      const expectedSignature = crypto
        .createHash('sha512')
        .update(rawSignature)
        .digest('hex');

      const notification = {
        order_id: 'ORDER-123',
        status_code: '200',
        gross_amount: '150000.00',
        signature_key: expectedSignature
      };

      const isValid = MidtransGateway.verifyWebhookSignature(notification);
      assert.equal(isValid, true);
    });

    it('should parse Midtrans transaction status correctly', () => {
      assert.equal(MidtransGateway.parseTransactionStatus({ transaction_status: 'settlement' }), 'SUCCESS');
      assert.equal(MidtransGateway.parseTransactionStatus({ transaction_status: 'capture', fraud_status: 'accept' }), 'SUCCESS');
      assert.equal(MidtransGateway.parseTransactionStatus({ transaction_status: 'pending' }), 'PENDING');
      assert.equal(MidtransGateway.parseTransactionStatus({ transaction_status: 'expire' }), 'EXPIRED');
      assert.equal(MidtransGateway.parseTransactionStatus({ transaction_status: 'deny' }), 'FAILED');
    });
  });

  describe('DOKU Service', () => {
    it('should generate DOKU signature', () => {
      const signature = DokuGateway.generateSignature(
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

      const result = await DokuGateway.createCheckout({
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
      const isValid = DokuGateway.verifyWebhookSignature(headers, rawBody);
      assert.equal(isValid, false);
    });
  });
});
