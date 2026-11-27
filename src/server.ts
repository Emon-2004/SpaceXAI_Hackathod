import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { stripeWebhookHandler } from './billing/webhook.js';
import { env } from './config/env.js';
import './db/client.js';
import { startScheduler } from './monitor/scheduler.js';
import { billingRouter } from './routes/billing.js';
import { storesRouter } from './routes/stores.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// Stripe webhooks require the raw request body for signature verification
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), stripeWebhookHandler);

app.use(express.json());

// Serve failure screenshots
app.use('/artifacts/failures', express.static(path.resolve(process.cwd(), 'artifacts', 'failures')));

// Serve static dashboard
app.use(express.static(path.resolve(__dirname, 'public')));

// Serve local mock store fixture for quick testing via "Fill Demo Selectors"
app.get('/demo-store', (_req, res) => {
  res.sendFile(path.resolve(process.cwd(), 'tests', 'mock-store.html'));
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() });
});

app.use('/api/stores', storesRouter);
app.use('/api/billing', billingRouter);

app.listen(env.PORT, () => {
  console.log(`CheckoutGuard server listening on ${env.APP_URL} (port ${env.PORT})`);
  startScheduler();
});
