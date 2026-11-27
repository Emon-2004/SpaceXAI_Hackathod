# Build & Verification Roadmap

## Phase 1: Scaffold & Database
- [ ] Initialize `package.json`, `tsconfig.json`, and install all packages from `DEPENDENCIES.md`.
- [ ] Implement `src/config/env.ts`, `src/db/schema.sql`, and `src/db/client.ts`.
- [ ] **Verify:** Run a quick script that initializes SQLite and confirms all 4 tables exist.

## Phase 2: Deterministic Playwright Monitor & Alerter
- [ ] Build `src/monitor/runner.ts` implementing the 5-step checkout flow with timeout handling (20s per step) and failure screenshots.
- [ ] Build `src/monitor/alerter.ts` for Slack webhooks (with 30-min cooldown + recovery notifications).
- [ ] Create a local mock e-commerce HTML test fixture (`tests/mock-store.html`) with a working and broken checkout toggle.
- [ ] **Verify:** Run `runner.ts` against `tests/mock-store.html` in both PASS and FAIL states; confirm screenshot creation and Slack payload formatting.

## Phase 3: Stripe Billing & Express API
- [ ] Build `src/billing/stripe.ts` and `src/billing/webhook.ts` with raw-body signature verification and `stripe_events` idempotency.
- [ ] Build `src/routes/stores.ts`, `src/routes/billing.ts`, and `src/monitor/scheduler.ts`.
- [ ] Wire up `src/server.ts` ensuring `/api/webhooks/stripe` uses `express.raw({ type: "application/json" })`.
- [ ] **Verify:** Run `npx tsc --noEmit` and test API endpoints + Stripe CLI webhook forwarding (`stripe listen --forward-to localhost:3000/api/webhooks/stripe`).

## Phase 4: Minimal Dashboard & Launch Polish
- [ ] Build `src/public/index.html` with a clean UI to add a store, click "Run Check Now", view pass/fail history + screenshots, and click "Upgrade / Manage Billing".
- [ ] Add a `Dockerfile` (based on `mcr.microsoft.com/playwright`) for 1-click deployment to Railway, Render, or Fly.io.
- [ ] **Verify:** Open the dashboard in Antigravity's browser, add the mock store, run a live check, and confirm the UI updates cleanly.