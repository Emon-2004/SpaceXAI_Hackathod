import type { IncomingMessage, ServerResponse } from 'node:http';
import { app } from '../src/server.js';
import { initDatabase } from '../src/db/client.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await initDatabase();
  app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
