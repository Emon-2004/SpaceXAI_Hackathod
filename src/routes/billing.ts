import { Router } from 'express';
import { z } from 'zod';
import { createCheckoutSession, createPortalSession, getPlanLimits, isStripeConfigured } from '../billing/stripe.js';
import { getDb } from '../db/client.js';

export const billingRouter = Router();

const DEFAULT_USER_ID = 1;

billingRouter.get('/status', async (_req, res) => {
  const db = getDb();
  const result = await db.execute({ sql: 'SELECT plan, subscription_status, stripe_customer_id FROM users WHERE id = ?', args: [DEFAULT_USER_ID] });
  const user = result.rows[0] as unknown as { plan: string; subscription_status: string; stripe_customer_id: string | null } | undefined;
  const plan = user?.plan ?? 'starter';
  res.json({ plan, subscription_status: user?.subscription_status ?? 'active', has_stripe_customer: Boolean(user?.stripe_customer_id), stripe_configured: isStripeConfigured(), limits: getPlanLimits(plan) });
});

billingRouter.post('/checkout', async (req, res) => {
  const parsed = z.object({ plan: z.enum(['starter', 'pro']) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid plan' }); return; }
  try {
    const url = await createCheckoutSession(DEFAULT_USER_ID, parsed.data.plan);
    res.json({ url });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create Checkout Session' });
  }
});

billingRouter.post('/portal', async (_req, res) => {
  try {
    const url = await createPortalSession(DEFAULT_USER_ID);
    res.json({ url });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create Portal Session' });
  }
});
