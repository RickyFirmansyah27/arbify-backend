import { createClient } from '@libsql/client';
import { config } from '../config/globalConfig.js';
import { Logger } from '../logger/index.js';

const log = Logger.with('DatabaseClient');

let client;
try {
  client = createClient({
    url: config.db.url || 'libsql://dummy-url.turso.io',
    authToken: config.db.authToken,
  });
} catch (err) {
  log.error(`⚠️ [DATABASE] Failed to initialize LibSQL client: ${err.message}`);
  client = {
    execute: async () => {
      throw new Error('Database client not initialized due to invalid URL');
    },
    batch: async () => {
      throw new Error('Database client not initialized due to invalid URL');
    },
  };
}

export { client };

export const CloseDbClient = () => {
  if (client && typeof client.close === 'function') {
    client.close();
  }
};
