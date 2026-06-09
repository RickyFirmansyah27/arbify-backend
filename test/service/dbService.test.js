import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { setupTestDb, seedTestDb, closeTestDb, getTestDbClient } from '../helper/dbHelper.js';
import { setupExchangeMock } from '../helper/exchangeMock.js';
import * as dbService from '../../src/infrastructure/database/dbService.js';

describe('Database Service Tests', () => {
  before(async () => {
    await setupTestDb();
    await seedTestDb();
    setupExchangeMock();
  });

  after(async () => {
    await closeTestDb();
  });

  it('should successfully run checkDbHealth', async () => {
    const isHealthy = await dbService.checkDbHealth();
    assert.equal(isHealthy, true);
  });

  it('should insert and query ticks', async () => {
    // Prepopulate first to avoid discarding our tick
    await dbService.ensurePrepopulatedTicks('solusdt');

    const unixTimestamp = Date.now() + 5000; // 5 seconds in the future to ensure it's the latest
    const isoTimestamp = new Date(unixTimestamp).toISOString();

    const tick = {
      timestamp: isoTimestamp,
      symbol: 'solusdt',
      binance_price: 150.0,
      bybit_price: 151.0,
      gateio_price: 150.5,
      tokocrypto_price: 150.2,
      indodax_price: 150.1,
      reku_price: 150.0,
      pintu_price: 150.3,
      best_buy_price: 150.0,
      best_buy_provider: 'reku',
      best_sell_price: 151.0,
      best_sell_provider: 'bybit',
      spread: 1.0,
      spread_percentage: 0.66,
    };

    // Insert tick
    await dbService.InsertTick(tick);

    // Insert real-time tick to in-memory store
    await dbService.InsertRealtimeTick('solusdt', 150.0, unixTimestamp);

    // Query latest tick
    const latest = await dbService.QueryLatestRealtimeTick('solusdt');
    assert.ok(latest);
    assert.equal(latest.price, 150.0);

    // Query stats
    const stats = await dbService.QueryDatabaseStats('solusdt', 300);
    assert.equal(stats.symbol, 'SOLUSDT');
    assert.equal(stats.min, 150.0);
    assert.equal(stats.max, 3000.0);

    // Query ledger
    const ledger = await dbService.QueryLedger('solusdt', 300, 1, 10);
    assert.equal(ledger.page, 1);
    assert.ok(ledger.ticks.length >= 1);
    assert.equal(ledger.ticks[0].symbol, 'solusdt');
  });

  it('should manage watchlist items', async () => {
    // Watchlist item for free_user (which should exist from seed, let's look up its ID)
    const client = getTestDbClient();
    const userRes = await client.execute({
      sql: 'SELECT id FROM users WHERE username = ?',
      args: ['free_user']
    });
    const userId = userRes.rows[0].id;

    // Add watchlist item
    await dbService.AddWatchlistItem(userId, 'eth', 5);

    // Get watchlist
    const watchlist = await dbService.GetWatchlistByUser(userId);
    assert.equal(watchlist.length, 1);
    assert.equal(watchlist[0].coin, 'eth');
    assert.equal(watchlist[0].threshold_score, 5);

    // Update threshold
    await dbService.UpdateWatchlistThreshold(userId, 'eth', 10);
    const updatedWatchlist = await dbService.GetWatchlistByUser(userId);
    assert.equal(updatedWatchlist[0].threshold_score, 10);

    // Delete item
    await dbService.DeleteWatchlistItem(userId, 'eth');
    const emptyWatchlist = await dbService.GetWatchlistByUser(userId);
    assert.equal(emptyWatchlist.length, 0);
  });

  it('should manage trade journal entries', async () => {
    const client = getTestDbClient();
    const userRes = await client.execute({
      sql: 'SELECT id FROM users WHERE username = ?',
      args: ['free_user']
    });
    const userId = userRes.rows[0].id;

    // Add journal entry
    const entryData = {
      coin: 'btc',
      buy_exchange: 'binance',
      sell_exchange: 'indodax',
      capital_idr: 10000000,
      actual_profit_idr: 200000,
      executed_at: new Date().toISOString(),
      notes: 'Test trade'
    };
    await dbService.AddTradeJournalEntry(userId, entryData);

    // Get entries
    const entries = await dbService.GetTradeJournalEntries(userId);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].coin, 'btc');

    // Get stats
    const stats = await dbService.GetTradeJournalStats(userId);
    assert.equal(Number(stats.total_trades), 1);
    assert.equal(Number(stats.total_profit), 200000);

    // Delete entry
    await dbService.DeleteTradeJournalEntry(entries[0].id, userId);
    const emptyEntries = await dbService.GetTradeJournalEntries(userId);
    assert.equal(emptyEntries.length, 0);
  });

  it('should manage orders', async () => {
    const orderData = {
      orderId: 'ORDER-12345',
      userId: 2,
      username: 'free_user',
      tier: 'STARTER',
      amount: 150000,
      status: 'pending'
    };

    // Create order
    await dbService.CreateOrder(orderData);

    // Get order
    const order = await dbService.GetOrderById('ORDER-12345');
    assert.ok(order);
    assert.equal(order.status, 'pending');

    // Update status
    await dbService.UpdateOrderStatus('ORDER-12345', 'settled');
    const updatedOrder = await dbService.GetOrderById('ORDER-12345');
    assert.equal(updatedOrder.status, 'settled');
  });

  it('should manage email verification tokens', async () => {
    const client = getTestDbClient();
    const userRes = await client.execute({
      sql: 'SELECT id FROM users WHERE username = ?',
      args: ['free_user']
    });
    const userId = userRes.rows[0].id;

    const token = 'verify-token-xyz';
    const expiresAt = new Date(Date.now() + 3600000).toISOString();

    // Set token
    await dbService.SetEmailVerificationToken(userId, token, expiresAt);

    // Get user by token
    const user = await dbService.GetUserByVerificationToken(token);
    assert.ok(user);
    assert.equal(user.username, 'free_user');

    // Mark email verified
    await dbService.MarkEmailVerified(userId);
    const verifiedUser = await dbService.GetUserById(userId);
    assert.equal(verifiedUser.email_verified, 1);
    assert.equal(verifiedUser.email_verification_token, null);
  });
});
