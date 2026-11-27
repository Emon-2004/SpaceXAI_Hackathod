import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { env } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveSchemaPath(): string {
  const localSchema = path.join(__dirname, 'schema.sql');
  if (fs.existsSync(localSchema)) {
    return localSchema;
  }
  return path.resolve(process.cwd(), 'src/db/schema.sql');
}

export function initDatabase(dbPath: string = env.DATABASE_PATH): Database.Database {
  const resolvedPath = path.resolve(process.cwd(), dbPath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  const db = new Database(resolvedPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const schemaSql = fs.readFileSync(resolveSchemaPath(), 'utf-8');
  db.exec(schemaSql);

  seedDefaultUser(db);
  return db;
}

function seedDefaultUser(db: Database.Database): void {
  const existing = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: number } | undefined;
  if (!existing) {
    const apiKey = `cg_${crypto.randomBytes(24).toString('hex')}`;
    db.prepare(
      `INSERT INTO users (email, api_key, plan, subscription_status)
       VALUES (?, ?, 'starter', 'active')`
    ).run('owner@localhost', apiKey);
  }
}

export const db = initDatabase();
