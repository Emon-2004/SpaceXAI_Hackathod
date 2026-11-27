# Antigravity Workspace Rules — CheckoutGuard

## Project Overview
We are building **CheckoutGuard**, a hard-coded, deterministic E-Commerce Checkout Health Monitor monetized via Stripe subscriptions. Read `PRD.md`, `ARCHITECTURE.md`, `DEPENDENCIES.md`, and `TASKS.md` before writing code.

## Core Engineering Rules
1. **100% Deterministic Execution:** Never call an LLM API at runtime. All store checks must run via hard-coded Playwright selectors, assertions, and timeouts.
2. **Runtime & Language:** Use Node.js 22+ and TypeScript (ESM). Validate all external inputs, webhooks, and config payloads with `zod`.
3. **Database:** Use `better-sqlite3` with WAL mode enabled. Keep all queries parameterized.
4. **Playwright Safety:**
   - Always run Chromium headless in isolated browser contexts (`browser.newContext()`).
   - Never submit real payment details or complete an order. Stop immediately after verifying the checkout page and payment form render.
   - Always capture a failure screenshot to `./artifacts/failures/` and close the browser in a `finally` block.
5. **Stripe Security:**
   - Always verify webhook signatures using the raw request body (`stripe.webhooks.constructEvent`).
   - Store processed Stripe event IDs in SQLite to guarantee idempotency.
   - Never hard-code API keys, webhook secrets, or Slack URLs.
6. **Execution Protocol:**
   - Work through `TASKS.md` one phase at a time.
   - After completing each phase, run type-checking (`npx tsc --noEmit`) and an end-to-end verification command before moving to the next phase.