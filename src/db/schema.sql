CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  api_key TEXT NOT NULL UNIQUE,
  stripe_customer_id TEXT UNIQUE,
  stripe_subscription_id TEXT UNIQUE,
  plan TEXT NOT NULL DEFAULT 'starter' CHECK (plan IN ('starter', 'pro')),
  subscription_status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
  last_status TEXT CHECK (last_status IN ('pass', 'fail') OR last_status IS NULL),
  last_alerted_at TEXT,
  last_checked_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS check_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pass', 'fail')),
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

CREATE INDEX IF NOT EXISTS idx_stores_user_id ON stores(user_id);
CREATE INDEX IF NOT EXISTS idx_check_runs_store_id_created ON check_runs(store_id, created_at DESC);
