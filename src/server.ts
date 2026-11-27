import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { stripeWebhookHandler } from './billing/webhook.js';
import { env } from './config/env.js';
import { initDatabase } from './db/client.js';
import { billingRouter } from './routes/billing.js';
import { storesRouter } from './routes/stores.js';
import { dispatchDueStores } from './monitor/scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const app = express();

// Stripe webhooks MUST receive raw body — mount BEFORE express.json()
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), stripeWebhookHandler);

app.use(express.json());

// Serve static dashboard
const candidates = [
  path.resolve(__dirname, 'public'),
  path.resolve(__dirname, '../public'),
  path.resolve(process.cwd(), 'public'),
  path.resolve(process.cwd(), 'src/public'),
  path.resolve(process.cwd(), 'dist/public')
];
for (const dir of candidates) {
  if (fs.existsSync(dir)) {
    app.use(express.static(dir));
  }
}

app.get('/', (_req, res) => {
  for (const dir of candidates) {
    const indexPath = path.join(dir, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
      return;
    }
  }
  res.status(200).send('<h1>CheckoutGuard API is running</h1>');
});

// Serve mock store fixture for local testing
const mockStorePath = path.resolve(process.cwd(), 'tests', 'mock-store.html');
app.get('/demo-store', (_req, res) => {
  res.sendFile(mockStorePath, (err) => {
    if (err) res.status(404).send('Mock store not found');
  });
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() });
});

// Vercel Cron endpoint — triggered by vercel.json cron schedule
app.get('/api/cron/run-checks', async (req, res) => {
  // Optionally protect with a secret header
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    const summary = await dispatchDueStores();
    res.json({ ok: true, ...summary });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Cron failed' });
  }
});

app.use('/api/stores', storesRouter);
app.use('/api/billing', billingRouter);

// Bootstrap DB on startup (local dev only — Vercel runs initDatabase per cold start)
if (!process.env.VERCEL) {
  initDatabase().then(() => {
    app.listen(env.PORT, () => {
      console.log(`CheckoutGuard server listening on ${env.APP_URL} (port ${env.PORT})`);
    });
  });
}

export { initDatabase } from './db/client.js';
