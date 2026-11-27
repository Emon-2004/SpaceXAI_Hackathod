# Dependencies & Environment Setup

## System Requirements
- **Node.js:** `22.x`, `24.x`, or `26.x` (Node 20 is no longer supported by Playwright 1.65+)
- **OS:** macOS 14+, Windows 11+, or Ubuntu 22.04 / 24.04 / 26.04

## Production Dependencies
| Package | Version | Purpose |
| :--- | :--- | :--- |
| `playwright` | `^1.65.1` | Headless Chromium automation for checkout verification |
| `stripe` | `^23.2.0` | Checkout Sessions, Customer Portal, and Webhook verification |
| `express` | `^5.1.0` | Lightweight HTTP server for dashboard, API, and Stripe webhooks |
| `better-sqlite3` | `^11.8.0` | Zero-config embedded database for stores, runs, and subscriptions |
| `node-cron` | `^3.0.3` | Deterministic scheduler for recurring store checks |
| `zod` | `^3.24.0` | Schema validation for monitor configs and API requests |
| `dotenv` | `^16.4.7` | Local environment variable loading |

## Dev Dependencies
| Package | Version | Purpose |
| :--- | :--- | :--- |
| `typescript` | `^5.8.0` | Static type checking |
| `tsx` | `^4.19.0` | Fast TypeScript execution in dev and scripts |
| `@types/node` | `^22.13.0` | Node.js type definitions |
| `@types/express` | `^5.0.0` | Express type definitions |
| `@types/better-sqlite3` | `^7.6.12` | SQLite type definitions |
| `@types/node-cron` | `^3.0.11` | Cron type definitions |

## Bootstrap Commands
```bash
npm init -y
npm pkg set type="module"
npm install playwright@^1.65.1 stripe@^23.2.0 express@^5.1.0 better-sqlite3@^11.8.0 node-cron@^3.0.3 zod@^3.24.0 dotenv@^16.4.7
npm install -D typescript@^5.8.0 tsx@^4.19.0 @types/node@^22.13.0 @types/express@^5.0.0 @types/better-sqlite3@^7.6.12 @types/node-cron@^3.0.11
npx playwright install chromium --with-deps
```

## Required Environment Variables (`.env.example`)
```env
PORT=3000
APP_URL=http://localhost:3000

# Stripe (Test mode first, swap to Live mode for launch)
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_STARTER=price_...   # $39/mo (up to 3 stores, 15-min interval)
STRIPE_PRICE_PRO=price_...       # $99/mo (up to 15 stores, 5-min interval)

# Alerting (Optional SMS via Twilio; Slack uses per-store webhook URL)
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM_NUMBER=
```