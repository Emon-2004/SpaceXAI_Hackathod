import { app, initDatabase } from '../src/server.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  await initDatabase();
  // @ts-expect-error — VercelRequest/Response are compatible with Express req/res
  app(req, res);
}
