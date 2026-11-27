import { getDb } from '../db/client.js';
import { getPlanLimits } from '../billing/stripe.js';
import { runAndPersistStoreCheck } from './runner.js';

interface DueStoreRow {
  id: number;
  name: string;
  interval_minutes: number;
  last_checked_at: string | null;
  plan: string;
}

// Called by Vercel Cron via GET /api/cron/run-checks
export async function dispatchDueStores(): Promise<{ dispatched: number; skipped: number }> {
  const db = getDb();
  const result = await db.execute(
    `SELECT s.id, s.name, s.interval_minutes, s.last_checked_at, u.plan
     FROM stores s
     JOIN users u ON s.user_id = u.id
     WHERE s.enabled = 1 AND u.subscription_status IN ('active', 'trialing')`
  );

  const stores = result.rows as unknown as DueStoreRow[];
  const now = Date.now();
  const checks: Promise<void>[] = [];
  let skipped = 0;

  for (const store of stores) {
    const limits = getPlanLimits(store.plan);
    const effectiveInterval = Math.max(store.interval_minutes, limits.minIntervalMinutes);
    const lastCheckedMs = store.last_checked_at ? Date.parse(store.last_checked_at) : 0;
    const isDue = !store.last_checked_at || Number.isNaN(lastCheckedMs) || now - lastCheckedMs >= effectiveInterval * 60_000;
    if (!isDue) { skipped++; continue; }

    checks.push(
      runAndPersistStoreCheck(store.id).then((res) => {
        console.log(`[Cron] Store #${store.id} "${store.name}": ${res.status.toUpperCase()} (${res.durationMs}ms)`);
      }).catch((err) => {
        console.error(`[Cron] Store #${store.id} "${store.name}" error:`, err);
      })
    );
  }

  await Promise.all(checks);
  return { dispatched: checks.length, skipped };
}
