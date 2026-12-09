import { Pool } from 'pg';

export function openPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is required. See .env.example.');
  return new Pool({ connectionString, connectionTimeoutMillis: 5000 });
}
