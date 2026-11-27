import type { IncomingMessage, ServerResponse } from 'node:http';
import { app } from '../src/server.js';
import { initDatabase } from '../src/db/client.js';

let dbReady = false;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!dbReady) {
    try {
      await initDatabase();
      dbReady = true;
    } catch (err) {
      console.error('DB init failed:', err);
      // Still serve the app — static files and health check work without DB
    }
  }
  app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
