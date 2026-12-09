import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateError, dateRanges, makeReports, readingError, todayInZone } from '../src/calendar.js';

test('business day advances at midnight IST, independent of host timezone', () => {
  assert.equal(todayInZone(new Date('2026-12-09T18:29:59Z')), '2026-12-09');
  assert.equal(todayInZone(new Date('2026-12-09T18:30:00Z')), '2026-12-10');
});

test('validation rejects impossible, malformed and future dates', () => {
  assert.equal(dateError('2024-02-29', '2026-12-09'), null);
  for (const date of ['2026-02-29', '2026-11-31', '2026-12-10', '26-1-1', '2026-00-01']) {
    assert.ok(dateError(date, '2026-12-09'), date);
  }
});

test('only whole number glucose values 40–600 and one named slot are valid', () => {
  const input = { date: '2026-12-09', slot: 'fasting' };
  for (const value of [undefined, null, '', '100', 39, 600.01, 99.5, 601]) {
    assert.ok(readingError({ ...input, value }, input.date), String(value));
  }
  for (const value of [40, 600]) assert.equal(readingError({ ...input, value }, input.date), null);
  assert.ok(readingError({ ...input, slot: 'night', value: 100 }, input.date));
});

test('calendar ranges roll over both leap months and the start of a new year', () => {
  assert.deepEqual(dateRanges('2024-03-04').previousMonth, { startDate: '2024-02-01', endDate: '2024-02-29' });
  assert.deepEqual(dateRanges('2026-01-17').previousMonth, { startDate: '2025-12-01', endDate: '2025-12-31' });
});

test('reports are bounded by the selected day, with rounded means and honest empty stats', () => {
  const rows = [
    { date: '2026-10-17', value: 600 },
    { date: '2026-10-15', value: 100 },
    { date: '2026-10-15', value: 101 },
    { date: '2026-10-15', value: 103 },
    { date: '2026-09-01', value: 51 },
    { date: '2026-09-30', value: 62 },
    { date: '2026-08-31', value: 600 }
  ];
  const ranges = dateRanges('2026-10-15');
  const result = makeReports(rows, ranges);
  assert.equal(result.daily.average, 101.3);
  assert.equal(result.daily.readings.length, 3);
  assert.equal(result.monthToDate.max, 103);
  assert.deepEqual(result.previousMonth, {
    startDate: '2026-09-01', endDate: '2026-09-30', min: 51, max: 62, average: 56.5, count: 2
  });
  assert.deepEqual(makeReports([], ranges).daily, {
    startDate: '2026-10-15', endDate: '2026-10-15', min: null, max: null, average: null, count: 0, readings: []
  });
});
