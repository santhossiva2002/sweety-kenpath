import { createApp } from './app.js';
import { openPool } from './db.js';

const pool = openPool();
pool.on('error', (error) => console.error('Database connection error:', error.code || error.name));
const port = Number(process.env.PORT ?? '3001');
const host = process.env.HOST ?? '0.0.0.0';
const server = createApp(pool).listen(port, host, () => console.log(`Sweety listening on port ${port}`));
const stop = () => server.close(async () => { await pool.end(); });
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
