import { randomBytes, createHash } from 'node:crypto';
import { resolve } from 'node:path';
import bcrypt from 'bcryptjs';
import express from 'express';
import { dateError, dateRanges, makeReports, readingError, slotLabel, todayInZone } from './calendar.js';

const cookie = 'sweety_session';
const sessionMs = 7 * 24 * 3600 * 1000;
const projectReading = 'id, to_char(reading_date, \'YYYY-MM-DD\') AS date, slot, value';
const readingOrder = "reading_date DESC, array_position(ARRAY['fasting','breakfast','lunch','dinner'], slot)";
const tokenHash = (token) => createHash('sha256').update(token).digest();
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validEmail = (email) => typeof email === 'string' && email.length <= 254
  && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const validPassword = (password) => typeof password === 'string'
  && password.length >= 8 && Buffer.byteLength(password, 'utf8') <= 72;
const normalizeEmail = (email) => typeof email === 'string' ? email.trim().toLowerCase() : '';
const syntheticHash = '$2b$12$7lI8Q0ADYhjPqiiJ1un/cOgt0iJytEm5R.VVDJNLfPGqMeZypEJrO';

function sessionToken(req) {
  const cookieValue = (req.headers.cookie ?? '').split(';').map((part) => part.trim())
    .find((part) => part.startsWith(cookie + '='));
  const token = cookieValue?.slice(cookie.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}

function fail(res, status, message) {
  return res.status(status).json({ message });
}

export function createApp(pool, {
  frontendDist = process.env.FRONTEND_DIST,
  secureCookie = process.env.COOKIE_SECURE === 'true',
  appOrigin = process.env.APP_ORIGIN,
  now = () => new Date()
} = {}) {
  const app = express();
  const api = express.Router();
  const cookieFlags = { httpOnly: true, secure: secureCookie, sameSite: 'strict', path: '/api' };

  app.disable('x-powered-by');
  async function health(_req, res) {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  }
  app.get('/health', health);
  api.get('/health', health);

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('Origin');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)
      && origin && origin !== (appOrigin || `${req.protocol}://${req.get('host')}`)) {
      return fail(res, 403, 'This request must come from the Sweety app.');
    }
    next();
  });
  api.use(express.json({ limit: '16kb' }));

  async function authenticated(req, res, next) {
    const token = sessionToken(req);
    if (!token) return fail(res, 401, 'Please log in.');
    const { rows: [user] } = await pool.query(
      `SELECT users.id, users.name, users.email FROM sessions JOIN users ON sessions.user_id = users.id
       WHERE sessions.token_hash = $1 AND sessions.expires_at > now()`, [tokenHash(token)]
    );
    if (!user) return fail(res, 401, 'Your session expired. Please log in.');
    req.user = user;
    next();
  }

  api.post('/auth/register', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (!name || name.length > 80) return fail(res, 400, 'Enter a name between 1 and 80 characters.');
    if (!validEmail(email)) return fail(res, 400, 'Enter a valid email address.');
    if (!validPassword(password)) return fail(res, 400, 'Password must be at least 8 characters and at most 72 UTF-8 bytes.');
    const passwordHash = await bcrypt.hash(password, 12);
    const { rows: [user] } = await pool.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email`, [name, email, passwordHash]
    );
    if (!user) return fail(res, 409, 'An account already exists for that email.');
    res.status(201).json({ user });
  });

  api.post('/auth/login', async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (!validEmail(email) || !validPassword(password)) {
      return fail(res, 401, 'Email or password is incorrect.');
    }
    const { rows: [user] } = await pool.query(
      'SELECT id, name, email, password_hash FROM users WHERE email = $1', [email]
    );
    const matches = await bcrypt.compare(password, user?.password_hash ?? syntheticHash);
    if (!user || !matches) return fail(res, 401, 'Email or password is incorrect.');

    const token = randomBytes(32).toString('hex');
    await pool.query(
      `INSERT INTO sessions (token_hash, user_id, expires_at)
       VALUES ($1, $2, now() + interval '7 days')`, [tokenHash(token), user.id]
    );
    const oldToken = sessionToken(req);
    if (oldToken) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(oldToken)]);
    // Remove expired tokens on successful login. Index avoids scanning active sessions.
    await pool.query('DELETE FROM sessions WHERE expires_at <= now()');
    res.cookie(cookie, token, { ...cookieFlags, maxAge: sessionMs });
    res.json({ user: { id: user.id, name: user.name, email: user.email } });
  });

  api.get('/auth/me', authenticated, (req, res) => res.json({ user: req.user }));

  api.post('/auth/logout', async (req, res) => {
    const token = sessionToken(req);
    if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
    res.clearCookie(cookie, cookieFlags).sendStatus(204);
  });

  api.get('/readings', authenticated, async (req, res) => {
    const { rows: readings } = await pool.query(
      `SELECT ${projectReading} FROM readings WHERE user_id = $1 ORDER BY ${readingOrder}`, [req.user.id]
    );
    res.json({ readings });
  });

  async function writeReading(req, res, edit) {
    if (edit && !uuid.test(req.params.id)) return fail(res, 404, 'Reading not found.');
    const error = readingError(req.body, todayInZone(now()));
    if (error) return fail(res, 400, error);
    const { date, slot, value } = req.body;
    const params = [req.user.id, date, slot, value];
    try {
      const { rows: [reading] } = edit
        ? await pool.query(
          `UPDATE readings SET reading_date = $2, slot = $3, value = $4
           WHERE user_id = $1 AND id = $5 RETURNING ${projectReading}`, [...params, req.params.id]
        )
        : await pool.query(
          `INSERT INTO readings (user_id, reading_date, slot, value)
           VALUES ($1, $2, $3, $4) RETURNING ${projectReading}`, params
        );
      if (!reading) return fail(res, 404, 'Reading not found.');
      return res.status(edit ? 200 : 201).json({ reading });
    } catch (error) {
      if (error?.code === '23505' && error?.constraint === 'readings_one_per_slot') {
        return fail(res, 409, `You already have a reading for ${slotLabel[slot]} on this date.`);
      }
      throw error;
    }
  }

  api.post('/readings', authenticated, (req, res) => writeReading(req, res, false));
  api.put('/readings/:id', authenticated, (req, res) => writeReading(req, res, true));
  api.delete('/readings/:id', authenticated, async (req, res) => {
    if (!uuid.test(req.params.id)) return fail(res, 404, 'Reading not found.');
    const { rowCount } = await pool.query(
      'DELETE FROM readings WHERE user_id = $1 AND id = $2', [req.user.id, req.params.id]
    );
    if (!rowCount) return fail(res, 404, 'Reading not found.');
    res.sendStatus(204);
  });

  api.get('/reports', authenticated, async (req, res) => {
    const date = req.query.date;
    const error = dateError(date, todayInZone(now()));
    if (error) return fail(res, 400, error);
    const ranges = dateRanges(date);
    const { rows } = await pool.query(
      `SELECT ${projectReading} FROM readings
       WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3 ORDER BY ${readingOrder}`,
      [req.user.id, ranges.previousMonth.startDate, date]
    );
    res.json(makeReports(rows, ranges));
  });

  api.use((_req, res) => fail(res, 404, 'API route not found.'));
  app.use('/api', api);

  if (frontendDist) {
    const folder = resolve(frontendDist);
    app.use(express.static(folder));
    app.get(/^\/.*$/, (_req, res) => res.sendFile(resolve(folder, 'index.html')));
  }

  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed') return fail(res, 400, 'Send a valid JSON request.');
    if (error.type === 'entity.too.large') return fail(res, 413, 'That request is too large.');
    // Avoid logging account data, raw request payloads, or connection strings.
    console.error('Sweety request failed:', error.code || error.name);
    return fail(res, 500, 'Something went wrong. Please try again.');
  });

  return app;
}
