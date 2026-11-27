import { createClient, type Client } from '@libsql/client';
import crypto from 'node:crypto';
import { env } from '../config/env.js';

let _db: Client | null = null;

export function getDb(): Client {
  if (_db) return _db;

  // On Vercel/serverless: no Turso configured → use /tmp (writable)
  // On local dev: use a local file
  const isServerless = process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME;
  const localPath = isServerless ? 'file:/tmp/checkoutguard.db' : 'file:./data/checkoutguard.db';
  const url = env.TURSO_DATABASE_URL && !env.TURSO_DATABASE_URL.includes('your-db') ? env.TURSO_DATABASE_URL : localPath;
  const authToken = env.TURSO_AUTH_TOKEN && !env.TURSO_AUTH_TOKEN.includes('your_turso') ? env.TURSO_AUTH_TOKEN : undefined;

  _db = createClient({ url, authToken });
  return _db;
}

export async function initDatabase(): Promise<void> {
  const db = getDb();

  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      api_key TEXT NOT NULL UNIQUE,
      stripe_customer_id TEXT UNIQUE,
      stripe_subscription_id TEXT UNIQUE,
      plan TEXT NOT NULL DEFAULT 'starter',
      subscription_status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      product_url TEXT NOT NULL,
      add_to_cart_selector TEXT NOT NULL,
      cart_ready_selector TEXT NOT NULL,
      promo_code TEXT,
      promo_input_selector TEXT,
      promo_submit_selector TEXT,
      promo_error_selector TEXT,
      checkout_button_selector TEXT NOT NULL,
      checkout_url_pattern TEXT NOT NULL,
      checkout_ready_selector TEXT NOT NULL,
      slack_webhook_url TEXT,
      alert_phone TEXT,
      interval_minutes INTEGER NOT NULL DEFAULT 15,
      last_status TEXT,
      last_alerted_at TEXT,
      last_checked_at TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS check_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      store_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      failed_step TEXT,
      error_message TEXT,
      duration_ms INTEGER NOT NULL,
      screenshot_path TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stripe_events (
      event_id TEXT PRIMARY KEY,
      processed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Seed default user if none exists
  const existing = await db.execute('SELECT id FROM users LIMIT 1');
  if (existing.rows.length === 0) {
    const apiKey = `cg_${crypto.randomBytes(24).toString('hex')}`;
    await db.execute({
      sql: `INSERT INTO users (email, api_key, plan, subscription_status) VALUES (?, ?, 'starter', 'active')`,
      args: ['owner@localhost', apiKey],
    });
  }
}
