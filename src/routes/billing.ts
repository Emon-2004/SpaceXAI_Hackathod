import { Router } from 'express';
import { z } from 'zod';
import {
  createCheckoutSession,
  createPortalSession,
  getPlanLimits,
  isStripeConfigured,
} from '../billing/stripe.js';
import { db } from '../db/client.js';

export const billingRouter = Router();

const checkoutSchema = z.object({
  plan: z.enum(['starter', 'pro']),
});

const DEFAULT_USER_ID = 1;

billingRouter.get('/status', (_req, res) => {
  const user = db
    .prepare('SELECT plan, subscription_status, stripe_customer_id FROM users WHERE id = ?')
    .get(DEFAULT_USER_ID) as
    | { plan: 'starter' | 'pro'; subscription_status: string; stripe_customer_id: string | null }
    | undefined;

  const plan = user?.plan ?? 'starter';
  res.json({
    plan,
    subscription_status: user?.subscription_status ?? 'active',
    has_stripe_customer: Boolean(user?.stripe_customer_id),
    stripe_configured: isStripeConfigured(),
    limits: getPlanLimits(plan),
  });
});

billingRouter.post('/checkout', async (req, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid plan', details: parsed.error.flatten().fieldErrors });
    return;
  }

  try {
    const url = await createCheckoutSession(DEFAULT_USER_ID, parsed.data.plan);
    res.json({ url });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create Checkout Session';
    res.status(400).json({ error: message });
  }
});

billingRouter.post('/portal', async (_req, res) => {
  try {
    const url = await createPortalSession(DEFAULT_USER_ID);
    res.json({ url });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create Portal Session';
    res.status(400).json({ error: message });
  }
});
