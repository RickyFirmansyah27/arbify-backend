import { createClient } from '@libsql/client';
import { config } from '../../src/infrastructure/config/globalConfig.js';
import { DROP_AND_CREATE_TABLES } from '../../src/infrastructure/database/queries.js';
import { RunMigration, CloseDbClient, ClearRealtimeTicksStore } from '../../src/infrastructure/database/dbService.js';
import { HashPassword } from '../../src/core/usecases/auth/cryptoHelper.js';

let testClient;

export const getTestDbClient = () => {
  if (!testClient) {
    testClient = createClient({
      url: config.db.url || 'file:test.db',
      authToken: config.db.authToken,
    });
  }
  return testClient;
};

export const closeTestDb = async () => {
  if (testClient && typeof testClient.close === 'function') {
    testClient.close();
    testClient = null;
  }
  CloseDbClient();
};

export const setupTestDb = async () => {
  const dbUrl = config.db.url || '';
  if (!dbUrl.startsWith('file:')) {
    console.warn('[TestDbHelper] SKIP DROP — remote DB detected (%s). Running migrations only.', dbUrl);
    ClearRealtimeTicksStore();
    await RunMigration();
    return;
  }

  const client = getTestDbClient();

  // Drop tables if they exist — only runs on local file: databases
  const dropTables = [
    'DROP TABLE IF EXISTS user_watchlist',
    'DROP TABLE IF EXISTS trade_journal',
    'DROP TABLE IF EXISTS orders',
    'DROP TABLE IF EXISTS affiliate_clicks',
    'DROP TABLE IF EXISTS users',
    'DROP TABLE IF EXISTS price_ticks'
  ];

  for (const sql of dropTables) {
    await client.execute(sql);
  }

  // Split DROP_AND_CREATE_TABLES by semicolon and execute statement by statement
  const statements = DROP_AND_CREATE_TABLES.split(';')
    .map(stmt => stmt.trim())
    .filter(stmt => stmt.length > 0);

  for (const sql of statements) {
    await client.execute(sql);
  }

  // Clear in-memory realtime ticks store for test isolation
  ClearRealtimeTicksStore();

  // Run migrations
  await RunMigration();
};

export const seedTestDb = async () => {
  const dbUrl = config.db.url || '';
  if (!dbUrl.startsWith('file:')) {
    console.warn('[TestDbHelper] SKIP SEED — remote DB detected.');
    return;
  }

  const client = getTestDbClient();
  const passwordHash = await HashPassword('password123');

  // Seed user: owner (verified)
  await client.execute({
    sql: 'INSERT INTO users (username, email, password_hash, role, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    args: ['owner', 'owner@gmail.com', passwordHash, 'owner', 1, new Date().toISOString()]
  });

  // Seed user: free_user (verified)
  await client.execute({
    sql: 'INSERT INTO users (username, email, password_hash, role, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    args: ['free_user', 'free@gmail.com', passwordHash, 'FREE', 1, new Date().toISOString()]
  });

  // Seed user: pro_user (verified)
  await client.execute({
    sql: 'INSERT INTO users (username, email, password_hash, role, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    args: ['pro_user', 'pro@gmail.com', passwordHash, 'PRO', 1, new Date().toISOString()]
  });
};
