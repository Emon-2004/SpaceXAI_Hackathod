# 🛡️ CheckoutGuard

> **Deterministic E-Commerce Checkout Health Monitor & Subscription Monetization Engine**

CheckoutGuard continuously runs automated, headless checkout runs against your e-commerce storefronts (Shopify, WooCommerce, custom carts) to catch silent revenue leaks: broken Add-to-Cart buttons, failing promo scripts, third-party JavaScript crashes, and broken payment gateways.

Monetized via built-in Stripe subscriptions (Starter & Pro tiers) with automated alerts through Slack Webhooks and Twilio SMS.

---

## ⚡ Key Highlights & Architecture

- **100% Deterministic Testing:** Uses hard-coded browser selectors, assertions, and timeouts. No flaky runtime LLMs.
- **Payment Safety:** Strictly stops after rendering and verifying the checkout page & payment form. Never submits actual credit card credentials or completes unauthorized test orders.
- **Serverless & Container Ready:**
  - **Local/Docker:** Powered by Node.js 22+, Playwright, and local SQLite database (`WAL` mode).
  - **Vercel/Cloud:** Compatible with `@sparticuz/chromium`, `@libsql/client` (Turso), and serverless execution.
- **Stripe Idempotency & Security:**
  - Validates webhooks using raw request bodies (`stripe.webhooks.constructEvent`).
  - Records processed event IDs in the database to prevent duplicate actions.
- **Intelligent Cooldown Alerting:**
  - 30-minute deduplication window for repeated failures.
  - Automatically dispatches recovery alerts when a failing store returns to `PASS`.

---

## 🔍 The 5-Step Checkout Inspection Flow

Every scheduled run deterministically validates these 5 sequential stages:

1. **Load Product Page:** Navigates to `product_url`, waits for `networkidle`, ensures HTTP status is 200 and captures uncaught client-side JavaScript console errors.
2. **Add to Cart:** Clicks `add_to_cart_selector` and waits for drawer or cart element (`cart_ready_selector`).
3. **Optional Promo Code:** Fills `promo_code` into `promo_input_selector`, triggers `promo_submit_selector`, and asserts no error banner matching `promo_error_selector` appears.
4. **Proceed to Checkout:** Clicks `checkout_button_selector`, asserts redirection matches `checkout_url_pattern`, and verifies `checkout_ready_selector` (payment container) renders.
5. **Record & Alert:**
   - **PASS:** Logs latency in milliseconds and clears alert state.
   - **FAIL:** Automatically takes a full-page screenshot (`./artifacts/failures/<runId>.png`), records failed step & error details, and sends Slack/SMS alerts.

---

## 💳 Stripe Monetization Model

| Feature | Starter Plan | Pro Plan |
| :--- | :--- | :--- |
| **Price** | $39 / month | $99 / month |
| **Store Monitoring Limit** | Up to 3 stores | Up to 15 stores |
| **Check Frequency** | Every 15 minutes | Every 5 minutes |
| **Alert Channels** | Slack Webhook | Slack Webhook + SMS (Twilio) |
| **Customer Portal** | Self-serve billing management | Self-serve billing management |

---

## 🚀 Getting Started Locally

### 1. Prerequisites
- **Node.js:** `v22.x` or higher
- **npm:** `v10.x` or higher

### 2. Installation
```bash
git clone https://github.com/Emon-2004/SpaceXAI_Hackathod.git
cd SpaceXAI_Hackathod
npm install
npx playwright install chromium
```

### 3. Configure Environment Variables
Copy the `.env.example` file:
```bash
cp .env.example .env
```
Populate your Stripe and Alerting keys in `.env`:
```env
PORT=3000
APP_URL=http://localhost:3000

# Stripe Configuration
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_STARTER=price_...
STRIPE_PRICE_PRO=price_...

# Optional Twilio SMS Configuration
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM_NUMBER=
```

### 4. Start the Application
```bash
# Run in development mode (with hot reload)
npm run dev

# Or build and run production
npm run build
npm start
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser to access the dashboard.

---

## 🧪 Testing & Verification

Run the comprehensive test suite verifying the database, Playwright runner (PASS and FAIL scenarios with screenshot capture), and alert cooldown logic:

```bash
npm run verify
```

To typecheck the entire TypeScript codebase:
```bash
npm run typecheck
```

---

## 🌐 Deploying to Production

### Option A: Render / Railway / Fly.io (Recommended Docker Deploy)
This project includes a production-ready `Dockerfile` with Chromium and system libraries pre-installed:
1. Connect your GitHub repository to **Render**, **Railway**, or **Fly.io**.
2. Select **Docker** deployment.
3. Configure the environment variables (`STRIPE_SECRET_KEY`, `APP_URL`, etc.).
4. Deploy! Chromium runs with full OS dependencies out of the box.

### Option B: Vercel Serverless
1. Connect this repository to your Vercel project.
2. Under Project Settings -> **Environment Variables**, configure:
   - `APP_URL`: Your Vercel domain (e.g. `https://spacexaihackathon.vercel.app`)
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`
   - `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` (Create a free database at [turso.tech](https://turso.tech))
3. Deploy! Vercel handles the API routing via `vercel.json` and `api/index.ts`.

---

## 📂 Project Directory Structure

```text
├── api/
│   └── index.ts              # Vercel serverless request bridge
├── public/
│   └── index.html            # Single-page interactive monitoring dashboard
├── src/
│   ├── server.ts             # Express application & static asset handler
│   ├── config/
│   │   └── env.ts            # Zod-validated environment variables
│   ├── db/
│   │   ├── client.ts         # libSQL/SQLite client & table schema initializer
│   │   └── schema.sql        # Database schema definitions
│   ├── monitor/
│   │   ├── runner.ts         # 5-step deterministic Playwright checkout tester
│   │   ├── alerter.ts        # Slack incoming webhook & Twilio SMS dispatcher
│   │   └── scheduler.ts      # Cron dispatcher evaluating store intervals
│   ├── billing/
│   │   ├── stripe.ts         # Stripe Checkout & Customer Portal session creators
│   │   └── webhook.ts        # Raw-body verified Stripe webhook listener
│   └── routes/
│       ├── stores.ts         # REST API for stores & check history
│       └── billing.ts        # REST API for billing sessions & subscriptions
├── tests/
│   ├── mock-store.html       # E-commerce fixture with toggleable broken modes
│   └── verify-all.ts         # Automated end-to-end verification script
├── Dockerfile                # Production container specification with Chromium
└── vercel.json               # Vercel serverless deployment & route config
```

---

## 📜 License
MIT License. Built for rock-solid e-commerce uptime and checkout reliability.
