import cron, { type ScheduledTask } from 'node-cron';
import { getPlanLimits } from '../billing/stripe.js';
import { db } from '../db/client.js';
import { runAndPersistStoreCheck } from './runner.js';

interface DueStoreRow {
  id: number;
  name: string;
  interval_minutes: number;
  last_checked_at: string | null;
  plan: string;
}

const runningStores = new Set<number>();

export async function dispatchDueStores(): Promise<void> {
  const stores = db
    .prepare(
      `SELECT s.id, s.name, s.interval_minutes, s.last_checked_at, u.plan
       FROM stores s
       JOIN users u ON s.user_id = u.id
       WHERE s.enabled = 1
         AND u.subscription_status IN ('active', 'trialing')`
    )
    .all() as DueStoreRow[];

  const now = Date.now();

  for (const store of stores) {
    if (runningStores.has(store.id)) {
      continue;
    }

    const limits = getPlanLimits(store.plan);
    const effectiveInterval = Math.max(store.interval_minutes, limits.minIntervalMinutes);
    const lastCheckedMs = store.last_checked_at ? Date.parse(store.last_checked_at) : 0;
    const isDue = !store.last_checked_at || Number.isNaN(lastCheckedMs) || now - lastCheckedMs >= effectiveInterval * 60_000;

    if (!isDue) {
      continue;
    }

    runningStores.add(store.id);
    runAndPersistStoreCheck(store.id)
      .then((res) => {
        console.log(`[Scheduler] Store #${store.id} (${store.name}): ${res.status.toUpperCase()} (${res.durationMs}ms)`);
      })
      .catch((err) => {
        console.error(`[Scheduler] Store #${store.id} (${store.name}) error:`, err);
      })
      .finally(() => {
        runningStores.delete(store.id);
      });
  }
}

export function startScheduler(): ScheduledTask {
  console.log('[Scheduler] Started 1-minute cron loop for due store checks');
  return cron.schedule('* * * * *', () => {
    void dispatchDueStores();
  });
}
