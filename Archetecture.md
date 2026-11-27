# Technical Architecture

## Directory Structure
```text
src/
├── server.ts                 # Express entry point + cron bootstrap
├── config/
│   └── env.ts                # Zod-validated environment variables
├── db/
│   ├── client.ts             # better-sqlite3 connection + schema init
│   └── schema.sql            # Tables: users, stores, check_runs, stripe_events
├── monitor/
│   ├── runner.ts             # Core 5-step Playwright checkout verifier
│   ├── scheduler.ts          # node-cron loop dispatching due stores
│   └── alerter.ts            # Slack webhook + optional Twilio SMS sender
├── billing/
│   ├── stripe.ts             # Stripe SDK client + Checkout/Portal helpers
│   └── webhook.ts            # Raw-body verified Stripe webhook handler
├── routes/
│   ├── stores.ts             # CRUD endpoints + POST /api/stores/:id/run-now
│   └── billing.ts            # POST /api/billing/checkout & /portal
└── public/
    └── index.html            # Clean single-page dashboard (status, logs, add store, billing button)
```

## SQLite Schema (`src/db/schema.sql`)
- **`users`**: `id`, `email`, `api_key`, `stripe_customer_id`, `stripe_subscription_id`, `plan` (`starter` | `pro`), `subscription_status`, `created_at`
- **`stores`**: `id`, `user_id`, `name`, `product_url`, `add_to_cart_selector`, `cart_ready_selector`, `promo_code`, `promo_input_selector`, `promo_submit_selector`, `checkout_button_selector`, `checkout_url_pattern`, `checkout_ready_selector`, `slack_webhook_url`, `alert_phone`, `interval_minutes`, `last_status`, `last_alerted_at`, `enabled`
- **`check_runs`**: `id`, `store_id`, `status` (`pass` | `fail`), `failed_step`, `error_message`, `duration_ms`, `screenshot_path`, `created_at`
- **`stripe_events`**: `event_id` (PRIMARY KEY), `processed_at`

## Key API Endpoints
- `GET /health` — Server health check.
- `POST /api/webhooks/stripe` — Raw-body Stripe webhook listener (must mount BEFORE `express.json()`).
- `GET /api/stores` & `POST /api/stores` — List and add monitored stores (enforces plan store limit).
- `POST /api/stores/:id/run` — Trigger an immediate manual checkout health check.
- `GET /api/stores/:id/runs` — Fetch last 50 check runs and screenshot paths.
- `POST /api/billing/checkout` — Create a Stripe Checkout Session for Starter or Pro.