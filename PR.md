# Product Requirements Document (PRD) — CheckoutGuard

## Problem Statement
Silent checkout failures (broken Add-to-Cart buttons, expired promo scripts, failed Shopify/Stripe scripts) cost e-commerce stores thousands of dollars before anyone notices.

## Core Monitor Flow (Per Store)
Each monitored store has a JSON selector config. On schedule, the Playwright worker executes these 5 deterministic steps:
1. **Load Product Page:** Navigate to `productUrl`, wait for `networkidle`, assert HTTP status 200 and zero uncaught page errors.
2. **Add to Cart:** Click `addToCartSelector`, wait for cart drawer/page or `cartReadySelector`.
3. **Optional Promo Code:** If `promoCode` and `promoInputSelector` are configured, fill and submit the promo code and verify no error banner matches `promoErrorSelector`.
4. **Proceed to Checkout:** Click `checkoutButtonSelector`, wait for URL to match `checkoutUrlPattern` (regex/substring) and assert `checkoutReadySelector` is visible.
5. **Record Result:**
   - **PASS:** Save latency (ms) and timestamp to SQLite.
   - **FAIL:** Capture full-page screenshot (`./artifacts/failures/<runId>.png`), log failed step + error message + console errors, and trigger alerts.

## Alerting Rules
- Send a Slack Incoming Webhook payload with store name, failed step, error message, timestamp, and link to the failure screenshot.
- If Twilio credentials and `alertPhone` are set, send a concise SMS alert.
- **Anti-Spam Cooldown:** Do not send duplicate alerts for the same store within 30 minutes unless the status transitions from `FAIL` -> `PASS` (send a "Checkout Recovered" alert).

## Stripe Monetization
- **Starter Plan ($39/mo):** Max 3 stores, checks every 15 minutes.
- **Pro Plan ($99/mo):** Max 15 stores, checks every 5 minutes.
- Users subscribe via Stripe Checkout or a Stripe Payment Link.
- Webhooks (`checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`) update the customer's `plan` and `status` in SQLite. Only stores belonging to `active` or `trialing` accounts are executed by the cron scheduler.