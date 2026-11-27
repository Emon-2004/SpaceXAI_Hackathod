import { Router } from 'express';
import { z } from 'zod';
import { getPlanLimits } from '../billing/stripe.js';
import { getDb } from '../db/client.js';
import { runAndPersistStoreCheck } from '../monitor/runner.js';
import type express from 'express';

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

storesRouter.get('/', async (_req, res) => {
  const db = getDb();
  const user = await db.execute({ sql: 'SELECT id, plan, subscription_status FROM users WHERE id = ?', args: [DEFAULT_USER_ID] });
  const stores = await db.execute({ sql: 'SELECT * FROM stores WHERE user_id = ? ORDER BY id DESC', args: [DEFAULT_USER_ID] });
  const userRow = user.rows[0] as unknown as { plan: string; subscription_status: string } | undefined;
  const limits = getPlanLimits(userRow?.plan ?? 'starter');
  res.json({ stores: stores.rows, plan: userRow?.plan ?? 'starter', subscription_status: userRow?.subscription_status ?? 'active', limits });
});

storesRouter.post('/', async (req, res) => {
  const parsed = createStoreSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const db = getDb();
  const user = await db.execute({ sql: 'SELECT id, plan, subscription_status FROM users WHERE id = ?', args: [DEFAULT_USER_ID] });
  const userRow = user.rows[0] as unknown as { plan: string } | undefined;
  if (!userRow) { res.status(404).json({ error: 'Account not found' }); return; }

  const limits = getPlanLimits(userRow.plan);
  const countResult = await db.execute({ sql: 'SELECT COUNT(*) as count FROM stores WHERE user_id = ?', args: [DEFAULT_USER_ID] });
  const count = Number((countResult.rows[0] as unknown as { count: number }).count);

  if (count >= limits.maxStores) {
    res.status(403).json({ error: `Store limit reached (${limits.maxStores} stores on ${userRow.plan} plan). Upgrade to Pro for up to 15 stores.` });
    return;
  }

  const data = parsed.data;
  const interval = Math.max(data.interval_minutes ?? limits.minIntervalMinutes, limits.minIntervalMinutes);

  const info = await db.execute({
    sql: `INSERT INTO stores (user_id, name, product_url, add_to_cart_selector, cart_ready_selector, promo_code, promo_input_selector, promo_submit_selector, promo_error_selector, checkout_button_selector, checkout_url_pattern, checkout_ready_selector, slack_webhook_url, alert_phone, interval_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [DEFAULT_USER_ID, data.name, data.product_url, data.add_to_cart_selector, data.cart_ready_selector, data.promo_code || null, data.promo_input_selector || null, data.promo_submit_selector || null, data.promo_error_selector || null, data.checkout_button_selector, data.checkout_url_pattern, data.checkout_ready_selector, data.slack_webhook_url || null, data.alert_phone || null, interval],
  });

  const created = await db.execute({ sql: 'SELECT * FROM stores WHERE id = ?', args: [info.lastInsertRowid!] });
  res.status(201).json({ store: created.rows[0] });
});

storesRouter.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: 'Invalid store ID' }); return; }
  const db = getDb();
  const result = await db.execute({ sql: 'DELETE FROM stores WHERE id = ? AND user_id = ?', args: [id, DEFAULT_USER_ID] });
  if (result.rowsAffected === 0) { res.status(404).json({ error: 'Store not found' }); return; }
  res.json({ deleted: true });
});

async function handleRunNow(storeId: number, res: express.Response) {
  const db = getDb();
  const store = await db.execute({ sql: 'SELECT id FROM stores WHERE id = ? AND user_id = ?', args: [storeId, DEFAULT_USER_ID] });
  if (store.rows.length === 0) { res.status(404).json({ error: 'Store not found' }); return; }
  try {
    const result = await runAndPersistStoreCheck(storeId);
    res.json({ result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Check failed' });
  }
}

storesRouter.post('/:id/run', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: 'Invalid store ID' }); return; }
  void handleRunNow(id, res);
});

storesRouter.post('/:id/run-now', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: 'Invalid store ID' }); return; }
  void handleRunNow(id, res);
});

storesRouter.get('/:id/runs', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: 'Invalid store ID' }); return; }
  const db = getDb();
  const runs = await db.execute({ sql: 'SELECT * FROM check_runs WHERE store_id = ? ORDER BY id DESC LIMIT 50', args: [id] });
  res.json({ runs: runs.rows });
});
