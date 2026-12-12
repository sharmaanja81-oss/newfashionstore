import { createClient } from '@libsql/client';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './config.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const tursoUrl = (process.env.TURSO_DATABASE_URL || '').trim();
const tursoToken = (process.env.TURSO_AUTH_TOKEN || '').trim();

let clientOptions;
if (tursoUrl) {
  clientOptions = {
    url: tursoUrl,
    authToken: tursoToken || undefined
  };
} else {
  const dbDir = path.join(rootDir, 'data');
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  const dbPath = path.join(dbDir, 'store.db');
  clientOptions = {
    url: `file:${dbPath.replace(/\\/g, '/')}`
  };
}

export const db = createClient(clientOptions);
export const isRemoteDb = Boolean(tursoUrl);

const txStorage = new AsyncLocalStorage();
function getExecutor() {
  return txStorage.getStore() || clientOrDb();
}
function clientOrDb() {
  return db;
}

let migrationsPromise = null;

/**
 * Runs all pending SQL migrations in /server/migrations/*.sql
 */
export function runMigrations() {
  if (migrationsPromise) return migrationsPromise;

  migrationsPromise = (async () => {
    try {
      await db.execute('PRAGMA foreign_keys = ON;');
    } catch (e) {
      // Remote libSQL manages foreign keys per connection
    }

    await db.execute(`
      CREATE TABLE IF NOT EXISTS migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = await queryAll('SELECT name FROM migrations');
    const appliedSet = new Set(appliedRows.map((r) => r.name));

    const migrationsDir = path.join(__dirname, 'migrations');
    if (!fs.existsSync(migrationsDir)) return;

    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      if (!appliedSet.has(file)) {
        console.log(`[DB] Applying migration: ${file}...`);
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');

        await transaction(async () => {
          await getExecutor().executeMultiple(sql);
          await execute('INSERT INTO migrations (name, applied_at) VALUES (?, ?)', [
            file,
            new Date().toISOString()
          ]);
        });
        console.log(`[DB] Migration ${file} applied successfully.`);
      }
    }
  })();

  return migrationsPromise;
}

/**
 * Executes an async callback within a database transaction.
 * Automatically commits if successful, rolls back if an error is thrown.
 */
export async function transaction(callback) {
  const existingTx = txStorage.getStore();
  if (existingTx) {
    return callback();
  }

  const tx = await db.transaction('write');
  try {
    const result = await txStorage.run(tx, callback);
    await tx.commit();
    return result;
  } catch (err) {
    try {
      await tx.rollback();
    } catch (rbErr) {
      // rollback error suppressed
    }
    throw err;
  }
}

/**
 * Helper to query one single record
 */
export async function queryOne(sql, params = []) {
  const res = await getExecutor().execute({ sql, args: params });
  return res.rows[0] ? { ...res.rows[0] } : null;
}

/**
 * Helper to query multiple records
 */
export async function queryAll(sql, params = []) {
  const res = await getExecutor().execute({ sql, args: params });
  return res.rows.map((r) => ({ ...r }));
}

/**
 * Helper to run INSERT, UPDATE, DELETE statements
 */
export async function execute(sql, params = []) {
  return getExecutor().execute({ sql, args: params });
}
