import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarToday, sameDaySlot, validateReading } from '../src/reading.js';

test('calendar rolls to the new day at midnight in India', () => {
  assert.equal(calendarToday(new Date('2026-12-08T18:29:59Z')), '2026-12-08');
  assert.equal(calendarToday(new Date('2026-12-08T18:30:00Z')), '2026-12-09');
});

test('reading accepts the bounds and rejects missing, fractional and out-of-range values', () => {
  const verify = (value) => validateReading({ date: '2026-12-09', value }, '2026-12-09');
  assert.equal(verify('40'), '');
  assert.equal(verify('600'), '');
  for (const value of ['', '39', '601', '110.5', '1e2']) assert.notEqual(verify(value), '', value);
});

test('future reading date gives a useful error', () => {
  assert.equal(validateReading({ date: '2026-12-10', value: '110' }, '2026-12-09'), 'Date cannot be in the future.');
});

test('duplicate slot cannot be added but same reading can be edited', () => {
  const reading = { id: 1, date: '2026-12-09', slot: 'lunch', value: 101 };
  assert.equal(sameDaySlot([reading], reading), true);
  assert.equal(sameDaySlot([reading], reading, 1), false);
  assert.equal(sameDaySlot([reading], { ...reading, slot: 'dinner' }), false);
});
