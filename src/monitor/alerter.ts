import path from 'node:path';
import { env } from '../config/env.js';

export interface AlertStoreInfo {
  id: number;
  name: string;
  product_url: string;
  slack_webhook_url: string | null;
  alert_phone: string | null;
  last_status: 'pass' | 'fail' | null;
  last_alerted_at: string | null;
}

export interface AlertCheckResult {
  status: 'pass' | 'fail';
  failedStep: string | null;
  errorMessage: string | null;
  durationMs: number;
  screenshotPath: string | null;
  timestamp: string;
}

const COOLDOWN_MS = 30 * 60 * 1000;

export function shouldSendAlert(
  previousStatus: 'pass' | 'fail' | null,
  lastAlertedAt: string | null,
  currentStatus: 'pass' | 'fail',
  nowMs: number = Date.now()
): { send: boolean; type: 'failure' | 'recovery' | null } {
  if (currentStatus === 'pass') {
    if (previousStatus === 'fail') {
      return { send: true, type: 'recovery' };
    }
    return { send: false, type: null };
  }

  // currentStatus === 'fail'
  if (previousStatus !== 'fail' || !lastAlertedAt) {
    return { send: true, type: 'failure' };
  }

  const lastAlertMs = Date.parse(lastAlertedAt);
  if (Number.isNaN(lastAlertMs) || nowMs - lastAlertMs >= COOLDOWN_MS) {
    return { send: true, type: 'failure' };
  }

  return { send: false, type: null };
}

export function buildSlackPayload(
  store: AlertStoreInfo,
  result: AlertCheckResult,
  alertType: 'failure' | 'recovery'
): Record<string, unknown> {
  if (alertType === 'recovery') {
    return {
      text: `Checkout Recovered: ${store.name}`,
      blocks: [
        {
          type: 'header',
          text: {
            type: 'plain_text',
            text: `Checkout Recovered: ${store.name}`,
          },
        },
        {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: `*Store:*\n${store.name}` },
            { type: 'mrkdwn', text: `*Latency:*\n${result.durationMs} ms` },
            { type: 'mrkdwn', text: `*Timestamp:*\n${result.timestamp}` },
            { type: 'mrkdwn', text: `*URL:*\n${store.product_url}` },
          ],
        },
      ],
    };
  }

  const screenshotUrl = result.screenshotPath
    ? `${env.APP_URL.replace(/\/$/, '')}/artifacts/failures/${path.basename(result.screenshotPath)}`
    : null;

  const fields = [
    { type: 'mrkdwn', text: `*Store:*\n${store.name}` },
    { type: 'mrkdwn', text: `*Failed Step:*\n${result.failedStep ?? 'Unknown'}` },
    { type: 'mrkdwn', text: `*Timestamp:*\n${result.timestamp}` },
    { type: 'mrkdwn', text: `*Error:*\n${result.errorMessage ?? 'Unknown error'}` },
  ];

  if (screenshotUrl) {
    fields.push({ type: 'mrkdwn', text: `*Screenshot:*\n<${screenshotUrl}|View Failure Screenshot>` });
  }

  return {
    text: `Checkout Alert: ${store.name} failed at ${result.failedStep ?? 'unknown step'}`,
    blocks: [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `Checkout Failure: ${store.name}`,
        },
      },
      {
        type: 'section',
        fields,
      },
    ],
  };
}

async function sendTwilioSms(to: string, body: string): Promise<void> {
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_FROM_NUMBER) {
    return;
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`;
  const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
  const form = new URLSearchParams({
    To: to,
    From: env.TWILIO_FROM_NUMBER,
    Body: body,
  });

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`Twilio SMS failed (${res.status}): ${text}`);
  }
}

export async function dispatchAlertsIfNeeded(
  store: AlertStoreInfo,
  result: AlertCheckResult
): Promise<boolean> {
  const decision = shouldSendAlert(
    store.last_status,
    store.last_alerted_at,
    result.status
  );

  if (!decision.send || !decision.type) {
    return false;
  }

  let sentAny = false;

  if (store.slack_webhook_url) {
    const payload = buildSlackPayload(store, result, decision.type);
    try {
      const res = await fetch(store.slack_webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        console.error(`Slack webhook failed (${res.status}): ${await res.text()}`);
      } else {
        sentAny = true;
      }
    } catch (err) {
      console.error('Slack webhook error:', err);
    }
  }

  if (store.alert_phone && env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM_NUMBER) {
    const smsText =
      decision.type === 'recovery'
        ? `[CheckoutGuard] RECOVERED: ${store.name} (${result.durationMs}ms)`
        : `[CheckoutGuard] FAIL: ${store.name} at "${result.failedStep}" - ${result.errorMessage ?? 'Error'}`;
    try {
      await sendTwilioSms(store.alert_phone, smsText.slice(0, 320));
      sentAny = true;
    } catch (err) {
      console.error('Twilio SMS error:', err);
    }
  }

  return sentAny;
}
