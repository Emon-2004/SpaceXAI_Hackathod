import type { Request, Response } from 'express';
import type Stripe from 'stripe';
import { env } from '../config/env.js';
import { getDb } from '../db/client.js';
import { getStripeClient, type PlanTier } from './stripe.js';

function resolvePlan(priceId: string | undefined): PlanTier {
  if (priceId && env.STRIPE_PRICE_PRO && priceId === env.STRIPE_PRICE_PRO) return 'pro';
  return 'starter';
}

export function stripeWebhookHandler(req: Request, res: Response): void {
  const signature = req.headers['stripe-signature'];
  if (!signature || typeof signature !== 'string') { res.status(400).json({ error: 'Missing stripe-signature header' }); return; }
  if (!env.STRIPE_WEBHOOK_SECRET || env.STRIPE_WEBHOOK_SECRET.includes('replace_me')) { res.status(500).json({ error: 'STRIPE_WEBHOOK_SECRET not configured' }); return; }

  let event: Stripe.Event;
  try {
    const stripe = getStripeClient();
    event = stripe.webhooks.constructEvent(req.body as Buffer, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    res.status(400).json({ error: `Webhook Error: ${err instanceof Error ? err.message : 'Invalid signature'}` });
    return;
  }

  void processEvent(event, res);
}

async function processEvent(event: Stripe.Event, res: Response): Promise<void> {
  const db = getDb();

  const existing = await db.execute({ sql: 'SELECT event_id FROM stripe_events WHERE event_id = ?', args: [event.id] });
  if (existing.rows.length > 0) { res.status(200).json({ received: true, duplicate: true }); return; }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = Number(session.client_reference_id ?? session.metadata?.userId ?? 1);
        const plan: PlanTier = session.metadata?.plan === 'pro' ? 'pro' : 'starter';
        const customerId = typeof session.customer === 'string' ? session.customer : null;
        const subscriptionId = typeof session.subscription === 'string' ? session.subscription : null;
        await db.execute({ sql: `UPDATE users SET stripe_customer_id = COALESCE(?, stripe_customer_id), stripe_subscription_id = COALESCE(?, stripe_subscription_id), plan = ?, subscription_status = 'active' WHERE id = ?`, args: [customerId, subscriptionId, plan, userId] });
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
        const plan = resolvePlan(sub.items.data[0]?.price?.id);
        await db.execute({ sql: `UPDATE users SET subscription_status = ?, plan = ?, stripe_subscription_id = ? WHERE stripe_customer_id = ? OR stripe_subscription_id = ?`, args: [sub.status, plan, sub.id, customerId, sub.id] });
        break;
      }
    }
    await db.execute({ sql: 'INSERT INTO stripe_events (event_id) VALUES (?)', args: [event.id] });
    res.status(200).json({ received: true });
  } catch (err) {
    console.error('Stripe webhook processing error:', err);
    res.status(500).json({ error: 'Failed to process event' });
  }
}
