import { Router } from 'express';
import { z } from 'zod';
import { getPlanLimits } from '../billing/stripe.js';
import { db } from '../db/client.js';
import { runAndPersistStoreCheck } from '../monitor/runner.js';

export const storesRouter = Router();

const createStoreSchema = z.object({
  name: z.string().trim().min(1).max(120),
  product_url: z.string().trim().url(),
  add_to_cart_selector: z.string().trim().min(1),
  cart_ready_selector: z.string().trim().min(1),
  promo_code: z.string().trim().optional().nullable(),
  promo_input_selector: z.string().trim().optional().nullable(),
  promo_submit_selector: z.string().trim().optional().nullable(),
  promo_error_selector: z.string().trim().optional().nullable(),
  checkout_button_selector: z.string().trim().min(1),
  checkout_url_pattern: z.string().trim().min(1),
  checkout_ready_selector: z.string().trim().min(1),
  slack_webhook_url: z.string().trim().url().optional().or(z.literal('')).nullable(),
  alert_phone: z.string().trim().optional().nullable(),
  interval_minutes: z.coerce.number().int().min(1).max(1440).optional(),
});

const DEFAULT_USER_ID = 1;

interface UserPlanRow {
  id: number;
  plan: 'starter' | 'pro';
  subscription_status: string;
}

storesRouter.get('/', (_req, res) => {
  const user = db
    .prepare('SELECT id, plan, subscription_status FROM users WHERE id = ?')
    .get(DEFAULT_USER_ID) as UserPlanRow | undefined;

  const stores = db
    .prepare('SELECT * FROM stores WHERE user_id = ? ORDER BY id DESC')
    .all(DEFAULT_USER_ID);

  const limits = getPlanLimits(user?.plan ?? 'starter');
  res.json({
    stores,
    plan: user?.plan ?? 'starter',
    subscription_status: user?.subscription_status ?? 'active',
    limits,
  });
});

storesRouter.post('/', (req, res) => {
  const parsed = createStoreSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors });
    return;
  }

  const user = db
    .prepare('SELECT id, plan, subscription_status FROM users WHERE id = ?')
    .get(DEFAULT_USER_ID) as UserPlanRow | undefined;

  if (!user) {
    res.status(404).json({ error: 'Account not found' });
    return;
  }

  const limits = getPlanLimits(user.plan);
  const countRow = db
    .prepare('SELECT COUNT(*) AS count FROM stores WHERE user_id = ?')
    .get(DEFAULT_USER_ID) as { count: number };

  if (countRow.count >= limits.maxStores) {
    res.status(403).json({
      error: `Store limit reached (${limits.maxStores} stores on ${user.plan} plan). Upgrade to Pro for up to 15 stores.`,
    });
    return;
  }

  const data = parsed.data;
  const interval = Math.max(data.interval_minutes ?? limits.minIntervalMinutes, limits.minIntervalMinutes);

  const info = db
    .prepare(
      `INSERT INTO stores (
        user_id, name, product_url, add_to_cart_selector, cart_ready_selector,
        promo_code, promo_input_selector, promo_submit_selector, promo_error_selector,
        checkout_button_selector, checkout_url_pattern, checkout_ready_selector,
        slack_webhook_url, alert_phone, interval_minutes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      DEFAULT_USER_ID,
      data.name,
      data.product_url,
      data.add_to_cart_selector,
      data.cart_ready_selector,
      data.promo_code || null,
      data.promo_input_selector || null,
      data.promo_submit_selector || null,
      data.promo_error_selector || null,
      data.checkout_button_selector,
      data.checkout_url_pattern,
      data.checkout_ready_selector,
      data.slack_webhook_url || null,
      data.alert_phone || null,
      interval
    );

  const created = db.prepare('SELECT * FROM stores WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ store: created });
});

storesRouter.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid store ID' });
    return;
  }
  const result = db.prepare('DELETE FROM stores WHERE id = ? AND user_id = ?').run(id, DEFAULT_USER_ID);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Store not found' });
    return;
  }
  res.json({ deleted: true });
});

async function handleRunNow(storeId: number, res: express.Response) {
  const store = db
    .prepare('SELECT id FROM stores WHERE id = ? AND user_id = ?')
    .get(storeId, DEFAULT_USER_ID) as { id: number } | undefined;

  if (!store) {
    res.status(404).json({ error: 'Store not found' });
    return;
  }

  try {
    const result = await runAndPersistStoreCheck(storeId);
    res.json({ result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Check failed';
    res.status(500).json({ error: message });
  }
}

import type express from 'express';

storesRouter.post('/:id/run', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid store ID' });
    return;
  }
  void handleRunNow(id, res);
});

storesRouter.post('/:id/run-now', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid store ID' });
    return;
  }
  void handleRunNow(id, res);
});

storesRouter.get('/:id/runs', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid store ID' });
    return;
  }
  const runs = db
    .prepare('SELECT * FROM check_runs WHERE store_id = ? ORDER BY id DESC LIMIT 50')
    .all(id);
  res.json({ runs });
});
