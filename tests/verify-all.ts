import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { getDb, initDatabase } from '../src/db/client.js';
import { buildSlackPayload, shouldSendAlert } from '../src/monitor/alerter.js';
import { runCheckoutCheck, type StoreMonitorConfig } from '../src/monitor/runner.js';

async function main() {
  console.log('--- Phase 1 Verification: SQLite Schema (local file) ---');
  await initDatabase();
  const db = getDb();

  const tables = await db.execute(
    "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
  );
  const tableNames = tables.rows.map((r) => (r as unknown as { name: string }).name);
  for (const required of ['users', 'stores', 'check_runs', 'stripe_events']) {
    assert.ok(tableNames.includes(required), `Missing table: ${required}`);
  }
  console.log('SQLite tables verified:', tableNames.join(', '));

  console.log('\n--- Phase 2 Verification: Playwright Runner (PASS & FAIL) + Alerter ---');
  const mockHtml = fs.readFileSync(path.resolve(process.cwd(), 'tests/mock-store.html'), 'utf-8');
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(mockHtml);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Failed to bind local mock server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const baseConfig: StoreMonitorConfig = {
      id: 999, name: 'Mock Sneaker Store',
      product_url: `${baseUrl}/product`,
      add_to_cart_selector: '#add-to-cart-btn',
      cart_ready_selector: '#cart-drawer',
      promo_code: 'SAVE10',
      promo_input_selector: '#promo-input',
      promo_submit_selector: '#apply-promo-btn',
      promo_error_selector: '#promo-error',
      checkout_button_selector: '#checkout-btn',
      checkout_url_pattern: 'checkout',
      checkout_ready_selector: '#payment-form',
      slack_webhook_url: null, alert_phone: null,
      last_status: null, last_alerted_at: null,
    };

    const passResult = await runCheckoutCheck(baseConfig, 'verify-pass');
    assert.equal(passResult.status, 'pass', `Expected PASS, got: ${passResult.errorMessage}`);
    console.log(`PASS check succeeded in ${passResult.durationMs}ms`);

    const failResult = await runCheckoutCheck({ ...baseConfig, product_url: `${baseUrl}/product?broken=promo` }, 'verify-fail');
    assert.equal(failResult.status, 'fail', 'Expected FAIL for broken promo');
    console.log(`FAIL check captured at ${failResult.screenshotPath}`);

    const now = Date.now();
    assert.deepEqual(shouldSendAlert(null, null, 'fail', now), { send: true, type: 'failure' });
    assert.deepEqual(shouldSendAlert('fail', new Date(now - 5 * 60_000).toISOString(), 'fail', now), { send: false, type: null });
    assert.deepEqual(shouldSendAlert('fail', new Date(now - 31 * 60_000).toISOString(), 'fail', now), { send: true, type: 'failure' });
    assert.deepEqual(shouldSendAlert('fail', new Date(now - 1 * 60_000).toISOString(), 'pass', now), { send: true, type: 'recovery' });

    const slackPayload = buildSlackPayload(baseConfig, failResult, 'failure');
    assert.ok(String(slackPayload.text).includes('Mock Sneaker Store'));
    console.log('Alerter cooldown, recovery, and Slack payload verified.');
  } finally {
    server.close();
  }

  console.log('\nALL VERIFICATIONS PASSED!');
}

main().catch((err) => { console.error('Verification failed:', err); process.exit(1); });
