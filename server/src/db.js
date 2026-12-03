import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

// Managed databases reached over the public internet need TLS; set PGSSL=true for that.
const ssl = process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined;

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl });

pool.on('error', (err) => console.error('[db] idle client error', err.message));

export const query = (text, params) => pool.query(text, params);

/**
 * Create tables + seed data on an empty database (e.g. a fresh cloud Postgres).
 * Locally, docker-compose already runs schema.sql on first start, so this is a no-op there.
 */
export async function ensureSchema() {
  const { rows } = await pool.query("SELECT to_regclass('public.users') AS t");
  if (rows[0].t) return false;
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'db', 'schema.sql');
  await pool.query(fs.readFileSync(file, 'utf8'));
  return true;
}
