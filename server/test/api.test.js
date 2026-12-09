import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { openPool } from '../src/db.js';
import { migrate } from '../src/migrate.js';

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl && process.env.npm_lifecycle_event === 'test:integration') {
  throw new Error('TEST_DATABASE_URL is required; use the isolated test database from the README.');
}

test('Sweety HTTP API with PostgreSQL', { skip: testUrl ? false : 'TEST_DATABASE_URL is not configured' }, async (t) => {
  // Every test run is isolated from other tests and from any existing tables.
  const schema = 'sweety_test_' + randomBytes(8).toString('hex');
  const admin = openPool(testUrl);
  let pool;
  let server;
  t.after(async () => {
    try {
      if (server) await new Promise((resolve) => server.close(resolve));
      if (pool) await pool.end();
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await admin.end();
    }
  });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const params = new URL(testUrl);
  params.searchParams.set('options', `-c search_path=${schema}`);
  pool = openPool(params.toString());
  await migrate(pool);
  await migrate(pool); // A second start must not duplicate migrations.
  server = createApp(pool, { now: () => new Date('2026-12-09T12:00:00Z') })
    .listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (url, { method = 'GET', body, cookie, headers = {} } = {}) => {
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + '/api' + url, { method, headers, body: JSON.stringify(body) });
    return {
      code: response.status, cookie: response.headers.get('set-cookie'),
      data: response.status === 204 ? null : await response.json()
    };
  };

  const alice = { name: 'Alice', email: 'alice@example.com', password: 'AliceTest123!' };
  const bob = { name: 'Bob', email: 'bob@example.com', password: 'BobTest123!' };
  const reading = { date: '2026-12-09', value: 100, slot: 'fasting' };
  let aliceSession, bobSession, aliceId;
  await t.test('sign-up requires login, passwords are bcrypt hashed, auth cookies are private', async () => {
    assert.equal((await request('/health')).code, 200);
    assert.equal((await request('/readings')).code, 401);
    assert.equal((await request('/auth/me')).code, 401);
    for (const person of [alice, bob]) {
      const signUp = await request('/auth/register', { method: 'POST', body: person });
      assert.equal(signUp.code, 201);
      assert.equal(signUp.cookie, null);
      assert.equal(signUp.data.user.email, person.email);
      assert.equal(signUp.data.user.password_hash, undefined);
    }
    const { rows: [{ password_hash: hash }] } = await pool.query('SELECT password_hash FROM users WHERE email = $1', [alice.email]);
    assert.match(hash, /^\$2[aby]\$12\$/);
    assert.notEqual(hash, alice.password);
    assert.equal((await request('/auth/register', { method: 'POST', body: alice })).code, 409);
    assert.equal((await request('/auth/login', {
      method: 'POST', body: { ...alice, password: 'wrongpass1' }
    })).code, 401);
    for (const person of [alice, bob]) {
      const login = await request('/auth/login', { method: 'POST', body: person, headers: { Origin: base } });
      assert.equal(login.code, 200);
      assert.match(login.cookie, /HttpOnly/i);
      assert.match(login.cookie, /SameSite=Strict/i);
      const session = login.cookie.split(';')[0];
      const me = await request('/auth/me', { cookie: session });
      assert.equal(me.data.user.email, person.email);
      if (person === alice) aliceSession = session;
      else bobSession = session;
    }
  });

  await t.test('create rejects invalid data and enforces one slot under concurrent writes', async () => {
    for (const patch of [{ value: null }, { value: 101.2 }, { value: 601 }, { date: '2026-12-10' }, { date: '2026-02-29' }, { slot: 'invalid' }]) {
      const result = await request('/readings', { method: 'POST', body: { ...reading, ...patch }, cookie: aliceSession });
      assert.equal(result.code, 400);
      assert.equal(typeof result.data.message, 'string');
    }
    const sends = await Promise.all([
      request('/readings', { method: 'POST', body: reading, cookie: aliceSession }),
      request('/readings', { method: 'POST', body: reading, cookie: aliceSession })
    ]);
    assert.deepEqual(sends.map(({ code }) => code).sort(), [201, 409]);
    assert.match(sends.find(({ code }) => code === 409).data.message, /already have a reading/i);
    aliceId = sends.find(({ code }) => code === 201).data.reading.id;
    assert.equal((await request('/readings', {
      method: 'POST', body: { ...reading, slot: 'lunch' }, cookie: aliceSession,
      headers: { Origin: 'https://example.net' }
    })).code, 403);

    const date = '2026-12-08';
    for (const slot of ['fasting', 'breakfast', 'lunch', 'dinner']) {
      assert.equal((await request('/readings', {
        method: 'POST', body: { date, slot, value: 150 }, cookie: aliceSession
      })).code, 201);
    }
    assert.equal((await request('/readings', {
      method: 'POST', body: { date, slot: 'dinner', value: 151 }, cookie: aliceSession
    })).code, 409);
    assert.equal((await request('/reports?date=' + date, { cookie: aliceSession })).data.daily.count, 4);
  });

  await t.test('ownership is checked on list, edit, delete and reports', async () => {
    const other = await request('/readings', { cookie: bobSession });
    assert.deepEqual(other.data.readings, []);
    const reports = await request('/reports?date=2026-12-09', { cookie: bobSession });
    assert.equal(reports.data.daily.count, 0);
    const url = '/readings/' + aliceId;
    assert.equal((await request(url, { method: 'PUT', body: reading, cookie: bobSession })).code, 404);
    assert.equal((await request(url, { method: 'DELETE', cookie: bobSession })).code, 404);
    assert.equal((await request('/readings', { method: 'POST', body: reading, cookie: bobSession })).code, 201);
    assert.equal((await request(url, { method: 'PUT', body: { ...reading, value: 600 }, cookie: aliceSession })).data.reading.value, 600);
  });

  await t.test('reports include full previous calendar month and exclude readings after selection', async () => {
    for (const item of [
      { date: '2026-12-02', value: 100, slot: 'fasting' },
      { date: '2026-12-02', value: 101, slot: 'lunch' },
      { date: '2026-12-02', value: 103, slot: 'dinner' },
      { date: '2026-11-01', value: 99, slot: 'dinner' },
      { date: '2026-11-30', value: 111, slot: 'dinner' }
    ]) assert.equal((await request('/readings', { method: 'POST', body: item, cookie: aliceSession })).code, 201);
    const { data } = await request('/reports?date=2026-12-02', { cookie: aliceSession });
    assert.equal(data.daily.average, 101.3);
    assert.deepEqual(data.daily.readings.map(({ slot }) => slot), ['fasting', 'lunch', 'dinner']);
    assert.equal(data.monthToDate.max, 103);
    assert.deepEqual(data.previousMonth, {
      startDate: '2026-11-01', endDate: '2026-11-30', count: 2, min: 99, max: 111, average: 105
    });
    assert.equal((await request('/readings/' + aliceId, { method: 'DELETE', cookie: aliceSession })).code, 204);
    assert.equal((await request('/reports?date=2026-12-09', { cookie: aliceSession })).data.daily.count, 0);
  });

  await t.test('logout revokes the token on the server', async () => {
    assert.equal((await request('/auth/logout', { method: 'POST', cookie: aliceSession })).code, 204);
    assert.equal((await request('/auth/me', { cookie: aliceSession })).code, 401);
  });
});
