import type { Request, Response } from 'express';
import type Stripe from 'stripe';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { getStripeClient, type PlanTier } from './stripe.js';

function resolvePlanFromPriceId(priceId: string | undefined): PlanTier {
  if (priceId && env.STRIPE_PRICE_PRO && priceId === env.STRIPE_PRICE_PRO) {
    return 'pro';
  }
  return 'starter';
}

export function stripeWebhookHandler(req: Request, res: Response): void {
  const signature = req.headers['stripe-signature'];
  if (!signature || typeof signature !== 'string') {
    res.status(400).json({ error: 'Missing stripe-signature header' });
    return;
  }

  if (!env.STRIPE_WEBHOOK_SECRET || env.STRIPE_WEBHOOK_SECRET.includes('replace_me')) {
    res.status(500).json({ error: 'STRIPE_WEBHOOK_SECRET is not configured' });
    return;
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripeClient();
    event = stripe.webhooks.constructEvent(req.body as Buffer, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid signature';
    console.error('Stripe webhook signature verification failed:', message);
    res.status(400).json({ error: `Webhook Error: ${message}` });
    return;
  }

  const alreadyProcessed = db
    .prepare('SELECT event_id FROM stripe_events WHERE event_id = ?')
    .get(event.id) as { event_id: string } | undefined;

  if (alreadyProcessed) {
    res.status(200).json({ received: true, duplicate: true });
    return;
  }

  const processEvent = db.transaction(() => {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = Number(session.client_reference_id ?? session.metadata?.userId ?? 1);
        const plan: PlanTier = session.metadata?.plan === 'pro' ? 'pro' : 'starter';
        const customerId =
          typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null;
        const subscriptionId =
          typeof session.subscription === 'string'
            ? session.subscription
            : session.subscription?.id ?? null;

        db.prepare(
          `UPDATE users
           SET stripe_customer_id = COALESCE(?, stripe_customer_id),
               stripe_subscription_id = COALESCE(?, stripe_subscription_id),
               plan = ?,
               subscription_status = 'active'
           WHERE id = ?`
        ).run(customerId, subscriptionId, plan, userId);
        break;
      }

      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
        const priceId = sub.items.data[0]?.price?.id;
        const plan = resolvePlanFromPriceId(priceId);

        db.prepare(
          `UPDATE users
           SET subscription_status = ?,
               plan = ?,
               stripe_subscription_id = ?
           WHERE stripe_customer_id = ? OR stripe_subscription_id = ?`
        ).run(sub.status, plan, sub.id, customerId, sub.id);
        break;
      }

      default:
        break;
    }

    db.prepare('INSERT INTO stripe_events (event_id) VALUES (?)').run(event.id);
  });

  try {
    processEvent();
    res.status(200).json({ received: true });
  } catch (err) {
    console.error('Error processing Stripe webhook event:', err);
    res.status(500).json({ error: 'Failed to process webhook event' });
  }
}
