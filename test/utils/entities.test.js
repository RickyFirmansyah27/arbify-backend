import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { User } from '../../src/core/entities/User.js';
import { ArbitrageOpportunity } from '../../src/core/entities/ArbitrageOpportunity.js';
import { Order } from '../../src/core/entities/Order.js';
import { Watchlist } from '../../src/core/entities/Watchlist.js';
import { TradeJournal } from '../../src/core/entities/TradeJournal.js';

describe('Core Entities Tests', () => {
  describe('User Entity', () => {
    it('creates a user with valid values and validates successfully', () => {
      const user = new User({
        id: 1,
        username: 'testuser',
        email: 'test@example.com'
      });
      assert.equal(user.username, 'testuser');
      assert.equal(user.email, 'test@example.com');
      assert.equal(user.role, 'user');
      assert.equal(user.onboardingCompleted, false);
      assert.equal(user.validate(), true);
    });

    it('throws validation error if username is missing', () => {
      const user = new User({
        id: 1,
        email: 'test@example.com'
      });
      assert.throws(() => {
        user.validate();
      }, /Validation failed: Username is required/);
    });

    it('throws validation error if email is missing', () => {
      const user = new User({
        id: 1,
        username: 'testuser'
      });
      assert.throws(() => {
        user.validate();
      }, /Validation failed: Email is required/);
    });
  });

  describe('ArbitrageOpportunity Entity', () => {
    it('validates a valid opportunity', () => {
      const opt = new ArbitrageOpportunity({
        id: 1,
        pair: 'BTC/IDR',
        buyExchange: 'Indodax',
        sellExchange: 'Tokocrypto',
        buyPrice: 1000000000,
        sellPrice: 1020000000,
        spreadPercentage: 2,
        estimatedProfit: 20000000
      });
      assert.equal(opt.validate(), true);
    });

    it('fails validation if invalid buy/sell exchange or price', () => {
      const opt = new ArbitrageOpportunity({
        id: 1,
        pair: 'BTC/IDR',
        buyExchange: '',
        sellExchange: 'Tokocrypto',
        buyPrice: 0,
        sellPrice: 100
      });
      assert.throws(() => {
        opt.validate();
      }, /Validation failed: Buy exchange is required, Buy price must be greater than zero/);
    });
  });

  describe('Order Entity', () => {
    it('validates a valid order', () => {
      const order = new Order({
        id: 'o-123',
        userId: 1,
        amount: 150000,
        paymentMethod: 'midtrans'
      });
      assert.equal(order.validate(), true);
    });

    it('fails validation on negative amount', () => {
      const order = new Order({
        id: 'o-123',
        userId: 1,
        amount: -10,
        paymentMethod: 'midtrans'
      });
      assert.throws(() => {
        order.validate();
      }, /Validation failed: Amount must be greater than zero/);
    });
  });

  describe('Watchlist Entity', () => {
    it('validates a valid watchlist item', () => {
      const wl = new Watchlist({
        id: 1,
        userId: 1,
        pair: 'USDT/IDR',
        minSpreadPercentage: 0.5
      });
      assert.equal(wl.validate(), true);
    });

    it('fails validation on negative spread', () => {
      const wl = new Watchlist({
        id: 1,
        userId: 1,
        pair: 'USDT/IDR',
        minSpreadPercentage: -0.1
      });
      assert.throws(() => {
        wl.validate();
      }, /Validation failed: Minimum spread percentage must be zero or positive/);
    });
  });

  describe('TradeJournal Entity', () => {
    it('validates a valid journal entry', () => {
      const tj = new TradeJournal({
        id: 1,
        userId: 1,
        pair: 'USDT/IDR',
        buyExchange: 'Indodax',
        sellExchange: 'Tokocrypto',
        amount: 100,
        buyPrice: 15000,
        sellPrice: 15100
      });
      assert.equal(tj.validate(), true);
    });
  });
});
