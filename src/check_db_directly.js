import { createClient } from '@libsql/client';
import dotenv from 'dotenv';

dotenv.config();

const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

async function main() {
  try {
    const res = await client.execute("SELECT * FROM whale_alerts");
    console.log("Total rows in whale_alerts:", res.rows.length);
    console.log("All rows:", res.rows);
  } catch (err) {
    console.error("Query failed:", err);
  }
  process.exit(0);
}

main();
