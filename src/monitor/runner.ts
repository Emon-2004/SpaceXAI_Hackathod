import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { db } from '../db/client.js';
import { dispatchAlertsIfNeeded } from './alerter.js';

export interface StoreMonitorConfig {
  id: number;
  name: string;
  product_url: string;
  add_to_cart_selector: string;
  cart_ready_selector: string;
  promo_code: string | null;
  promo_input_selector: string | null;
  promo_submit_selector: string | null;
  promo_error_selector: string | null;
  checkout_button_selector: string;
  checkout_url_pattern: string;
  checkout_ready_selector: string;
  slack_webhook_url: string | null;
  alert_phone: string | null;
  last_status: 'pass' | 'fail' | null;
  last_alerted_at: string | null;
}

export interface CheckRunResult {
  runId: string;
  status: 'pass' | 'fail';
  failedStep: string | null;
  errorMessage: string | null;
  durationMs: number;
  screenshotPath: string | null;
  consoleErrors: string[];
  timestamp: string;
}

const STEP_TIMEOUT_MS = 20_000;
const ARTIFACTS_FAILURES_DIR = path.resolve(process.cwd(), 'artifacts', 'failures');

function matchesUrlPattern(url: string, pattern: string): boolean {
  try {
    const regex = new RegExp(pattern);
    return regex.test(url);
  } catch {
    return url.includes(pattern);
  }
}

export async function runCheckoutCheck(
  config: StoreMonitorConfig,
  runId: string = crypto.randomUUID()
): Promise<CheckRunResult> {
  const startedAt = Date.now();
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  let currentStep = 'Load Product Page';
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  let page: Page | null = null;

  try {
    browser = await chromium.launch({ headless: true });
    context = await browser.newContext();
    page = await context.newPage();

    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // Step 1: Load Product Page
    currentStep = 'Load Product Page';
    const response = await page.goto(config.product_url, {
      waitUntil: 'networkidle',
      timeout: STEP_TIMEOUT_MS,
    });

    if (!response) {
      throw new Error(`No HTTP response received from ${config.product_url}`);
    }
    if (response.status() !== 200) {
      throw new Error(`Expected HTTP 200, got ${response.status()}`);
    }
    if (pageErrors.length > 0) {
      throw new Error(`Uncaught page error(s): ${pageErrors.join('; ')}`);
    }

    // Step 2: Add to Cart
    currentStep = 'Add to Cart';
    await page.locator(config.add_to_cart_selector).first().click({
      timeout: STEP_TIMEOUT_MS,
    });
    await page.locator(config.cart_ready_selector).first().waitFor({
      state: 'visible',
      timeout: STEP_TIMEOUT_MS,
    });

    // Step 3: Optional Promo Code
    if (config.promo_code && config.promo_input_selector) {
      currentStep = 'Optional Promo Code';
      const promoInput = page.locator(config.promo_input_selector).first();
      await promoInput.fill(config.promo_code, { timeout: STEP_TIMEOUT_MS });

      if (config.promo_submit_selector) {
        await page.locator(config.promo_submit_selector).first().click({
          timeout: STEP_TIMEOUT_MS,
        });
      } else {
        await promoInput.press('Enter', { timeout: STEP_TIMEOUT_MS });
      }

      if (config.promo_error_selector) {
        await page.waitForTimeout(300);
        const errorBanner = page.locator(config.promo_error_selector).first();
        if (await errorBanner.isVisible()) {
          const bannerText = (await errorBanner.textContent())?.trim() || 'Promo error visible';
          throw new Error(`Promo code error: ${bannerText}`);
        }
      }
    }

    // Step 4: Proceed to Checkout (stop before payment submission)
    currentStep = 'Proceed to Checkout';
    await page.locator(config.checkout_button_selector).first().click({
      timeout: STEP_TIMEOUT_MS,
    });

    await page.waitForURL(
      (url) => matchesUrlPattern(url.toString(), config.checkout_url_pattern),
      { timeout: STEP_TIMEOUT_MS }
    );

    await page.locator(config.checkout_ready_selector).first().waitFor({
      state: 'visible',
      timeout: STEP_TIMEOUT_MS,
    });

    if (pageErrors.length > 0) {
      throw new Error(`Uncaught page error(s) during checkout: ${pageErrors.join('; ')}`);
    }

    return {
      runId,
      status: 'pass',
      failedStep: null,
      errorMessage: null,
      durationMs: Date.now() - startedAt,
      screenshotPath: null,
      consoleErrors,
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : String(err);
    const errorMessage =
      consoleErrors.length > 0
        ? `${rawMessage} | Console errors: ${consoleErrors.slice(0, 3).join('; ')}`
        : rawMessage;

    let screenshotPath: string | null = null;
    if (page) {
      try {
        fs.mkdirSync(ARTIFACTS_FAILURES_DIR, { recursive: true });
        const filePath = path.join(ARTIFACTS_FAILURES_DIR, `${runId}.png`);
        await page.screenshot({ path: filePath, fullPage: true });
        screenshotPath = `./artifacts/failures/${runId}.png`;
      } catch (screenshotErr) {
        console.error('Failed to capture failure screenshot:', screenshotErr);
      }
    }

    return {
      runId,
      status: 'fail',
      failedStep: currentStep,
      errorMessage,
      durationMs: Date.now() - startedAt,
      screenshotPath,
      consoleErrors,
      timestamp: new Date().toISOString(),
    };
  } finally {
    if (context) {
      await context.close().catch(() => {});
    }
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}

export async function runAndPersistStoreCheck(storeId: number): Promise<CheckRunResult> {
  const store = db
    .prepare('SELECT * FROM stores WHERE id = ?')
    .get(storeId) as StoreMonitorConfig | undefined;

  if (!store) {
    throw new Error(`Store ${storeId} not found`);
  }

  const runId = `store-${storeId}-${Date.now()}`;
  const result = await runCheckoutCheck(store, runId);

  db.prepare(
    `INSERT INTO check_runs (store_id, status, failed_step, error_message, duration_ms, screenshot_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    store.id,
    result.status,
    result.failedStep,
    result.errorMessage,
    result.durationMs,
    result.screenshotPath,
    result.timestamp
  );

  const alerted = await dispatchAlertsIfNeeded(store, result);

  if (alerted) {
    db.prepare(
      `UPDATE stores SET last_status = ?, last_checked_at = ?, last_alerted_at = ? WHERE id = ?`
    ).run(result.status, result.timestamp, result.timestamp, store.id);
  } else {
    db.prepare(
      `UPDATE stores SET last_status = ?, last_checked_at = ? WHERE id = ?`
    ).run(result.status, result.timestamp, store.id);
  }

  return result;
}
