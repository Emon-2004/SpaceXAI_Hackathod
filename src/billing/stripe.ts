import Stripe from 'stripe';
import { env } from '../config/env.js';
import { db } from '../db/client.js';

export type PlanTier = 'starter' | 'pro';

export const PLAN_LIMITS: Record<PlanTier, { maxStores: number; minIntervalMinutes: number }> = {
  starter: { maxStores: 3, minIntervalMinutes: 15 },
  pro: { maxStores: 15, minIntervalMinutes: 5 },
};

export function getPlanLimits(plan: string): { maxStores: number; minIntervalMinutes: number } {
  return plan === 'pro' ? PLAN_LIMITS.pro : PLAN_LIMITS.starter;
}

export function isStripeConfigured(): boolean {
  return (
    Boolean(env.STRIPE_SECRET_KEY) &&
    !env.STRIPE_SECRET_KEY.includes('replace_me') &&
    env.STRIPE_SECRET_KEY.startsWith('sk_')
  );
}

export function getStripeClient(): Stripe {
  if (!isStripeConfigured()) {
    throw new Error('Stripe is not configured. Set STRIPE_SECRET_KEY in .env.');
  }
  return new Stripe(env.STRIPE_SECRET_KEY);
}

interface UserRow {
  id: number;
  email: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan: PlanTier;
  subscription_status: string;
}

export async function createCheckoutSession(userId: number, plan: PlanTier): Promise<string> {
  const stripe = getStripeClient();
  const priceId = plan === 'pro' ? env.STRIPE_PRICE_PRO : env.STRIPE_PRICE_STARTER;

  if (!priceId || priceId.includes('replace_me')) {
    throw new Error(`Stripe price ID for "${plan}" plan is not configured in .env.`);
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  if (!user) {
    throw new Error('User not found');
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${env.APP_URL.replace(/\/$/, '')}/?billing=success`,
    cancel_url: `${env.APP_URL.replace(/\/$/, '')}/?billing=canceled`,
    client_reference_id: String(user.id),
    metadata: {
      userId: String(user.id),
      plan,
    },
    ...(user.stripe_customer_id
      ? { customer: user.stripe_customer_id }
      : user.email && user.email !== 'owner@localhost'
        ? { customer_email: user.email }
        : {}),
  });

  if (!session.url) {
    throw new Error('Stripe Checkout Session did not return a URL');
  }

  return session.url;
}

export async function createPortalSession(userId: number): Promise<string> {
  const stripe = getStripeClient();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;

  if (!user || !user.stripe_customer_id) {
    throw new Error('No Stripe customer associated with this account yet. Subscribe first.');
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: user.stripe_customer_id,
    return_url: `${env.APP_URL.replace(/\/$/, '')}/`,
  });

  return session.url;
}
