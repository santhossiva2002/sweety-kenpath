import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { openPool } from './db.js';

export async function migrate(pool) {
  const folder = new URL('../migrations/', import.meta.url);
  const names = (await readdir(folder)).filter((file) => /^\d+_.+\.sql$/.test(file)).sort();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(216351870)');
    await client.query('CREATE TABLE IF NOT EXISTS sweety_migrations (name TEXT PRIMARY KEY)');
    for (const name of names) {
      if ((await client.query('SELECT 1 FROM sweety_migrations WHERE name = $1', [name])).rowCount) continue;
      await client.query(await readFile(new URL(name, folder), 'utf8'));
      await client.query('INSERT INTO sweety_migrations (name) VALUES ($1)', [name]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = openPool();
  try {
    await migrate(pool);
    console.log('Database is up to date.');
  } finally {
    await pool.end();
  }
}
