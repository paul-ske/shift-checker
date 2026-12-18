import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, daysBetween, shiftOn, dayStatus, bothOff, isOvernight, formatHours,
  encodeConfig, decodeConfig, normalizeConfig, weekday, today, busyOn, cleanTime, shareCodeFrom,
} from '../shifts.js';

const D = { label: 'Day', start: '07:00', end: '19:00' };
const N = { label: 'Night', start: '19:00', end: '07:00' };
const fourOnFourOff = { name: 'A', anchorDate: '2026-01-05', cycle: [D, D, D, D, null, null, null, null], exceptions: {} };
const dn = { name: 'B', anchorDate: '2026-01-01', cycle: [D, D, N, N, null, null, null, null], exceptions: {} };

test('date arithmetic across month, year end and leap day', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(daysBetween('2026-12-25', '2027-01-05'), 11);
  assert.equal(daysBetween('2027-01-05', '2026-12-25'), -11);
});

test('daysBetween is exact across DST changes', () => {
  // UK and US clock changes in March and October/November
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.equal(daysBetween('2026-10-24', '2026-10-26'), 2);
  assert.equal(daysBetween('2026-01-01', '2026-12-31'), 364);
});

test('cycle position from the anchor and wrapping round', () => {
  assert.equal(shiftOn(fourOnFourOff, '2026-01-05'), D); // day 1
  assert.equal(shiftOn(fourOnFourOff, '2026-01-08'), D); // day 4
  assert.equal(shiftOn(fourOnFourOff, '2026-01-09'), null); // day 5 off
  assert.equal(shiftOn(fourOnFourOff, '2026-01-13'), D); // day 9 = day 1 again
  assert.equal(shiftOn(fourOnFourOff, '2027-01-05'), shiftOn(fourOnFourOff, addDays('2027-01-05', 8 * 10)));
});

test('dates before the anchor use a true modulo', () => {
  assert.equal(shiftOn(fourOnFourOff, '2026-01-04'), null); // day 8 of previous cycle
  assert.equal(shiftOn(fourOnFourOff, '2026-01-01'), null); // day 5
  assert.equal(shiftOn(fourOnFourOff, '2025-12-31'), D); // day 4
  assert.equal(shiftOn(fourOnFourOff, '2025-12-28'), D); // day 1
});

test('exceptions override the cycle, including turning a work day off', () => {
  const ot = { label: 'Overtime', start: '08:00', end: '12:00' };
  const w = { ...fourOnFourOff, exceptions: { '2026-01-05': null, '2026-01-09': ot } };
  assert.equal(shiftOn(w, '2026-01-05'), null);
  assert.deepEqual(shiftOn(w, '2026-01-09'), ot);
  assert.equal(shiftOn(w, '2026-01-06'), D);
});

test('overnight shifts and the carry-over into the next morning', () => {
  assert.equal(isOvernight(N), true);
  assert.equal(isOvernight(D), false);
  assert.equal(formatHours(N), '19:00 – 07:00 (next day)');
  const s3 = dayStatus(dn, '2026-01-03'); // first night
  assert.equal(s3.overnight, true);
  assert.equal(s3.carryover, null);
  const s5 = dayStatus(dn, '2026-01-05'); // first off day, finishing second night
  assert.equal(s5.shift, null);
  assert.equal(s5.carryover, N);
});

test('bothOff', () => {
  // A is off 9-12 Jan, B is off 5-8 and 13-16 Jan: their off blocks never overlap
  assert.equal(bothOff([fourOnFourOff, dn], '2026-01-09'), false);
  assert.equal(bothOff([fourOnFourOff, dn], '2026-01-14'), false);
  const alwaysOff = { name: 'C', anchorDate: '2026-01-01', cycle: [null], exceptions: {} };
  assert.equal(bothOff([fourOnFourOff, alwaysOff], '2026-01-10'), true);
  assert.equal(bothOff([fourOnFourOff, alwaysOff], '2026-01-05'), false);
});

test('the morning after a night shift is not a day off', () => {
  // B's second night is 4 Jan, finishing 07:00 on 5 Jan
  assert.equal(shiftOn(dn, '2026-01-05'), null);
  assert.equal(busyOn(dn, '2026-01-05'), true);
  assert.equal(busyOn(dn, '2026-01-06'), false);
  const alwaysOff = { name: 'C', anchorDate: '2026-01-01', cycle: [null], exceptions: {} };
  assert.equal(bothOff([dn, alwaysOff], '2026-01-05'), false);
  assert.equal(bothOff([dn, alwaysOff], '2026-01-06'), true);
});

test('share encoding round-trips, including non-ASCII names', () => {
  const cfg = normalizeConfig({ workers: [{ ...fourOnFourOff, name: 'Siân 👩‍⚕️', colour: '#ff0000' }, dn] });
  const s = encodeConfig(cfg);
  assert.match(s, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeConfig(s), cfg);
});

test('normalizeConfig rejects junk and cleans bad fields', () => {
  assert.throws(() => normalizeConfig({}));
  assert.throws(() => normalizeConfig({ workers: [] }));
  const c = normalizeConfig({ workers: [{ name: 'X', colour: 'red', anchorDate: 'nope',
    cycle: [{ start: '25:00', end: '07:00' }, D], exceptions: { bad: D, '2026-01-01': D } }] });
  assert.equal(c.workers[0].colour, '#3b82f6');
  assert.equal(c.workers[0].cycle[0], null);
  assert.deepEqual(Object.keys(c.workers[0].exceptions), ['2026-01-01']);
});

test('normalizeConfig skips bad worker entries instead of failing', () => {
  const c = normalizeConfig({ workers: [null, 'x', [], { ...dn, exceptions: null }] });
  assert.equal(c.workers.length, 1);
  assert.equal(c.workers[0].name, 'B');
  assert.deepEqual(c.workers[0].exceptions, {});
  assert.throws(() => normalizeConfig({ workers: [null] }));
});

test('cleanTime accepts HH:MM and drops seconds', () => {
  assert.equal(cleanTime('07:00'), '07:00');
  assert.equal(cleanTime('07:00:00'), '07:00');
  assert.equal(cleanTime('7am'), null);
  assert.equal(cleanTime(''), null);
  assert.equal(normalizeConfig({ workers: [{ cycle: [{ label: 'D', start: '07:00:00', end: '19:00' }] }] }).workers[0].cycle[0].start, '07:00');
});

test('shareCodeFrom reads a pasted link or a bare code', () => {
  const code = encodeConfig({ workers: [dn] });
  assert.equal(shareCodeFrom(`https://x.github.io/shift-checker/#setup=${code}`), code);
  assert.equal(shareCodeFrom(`  Here you go: https://x/#setup=${code} `), code);
  assert.equal(shareCodeFrom(code), code);
  assert.equal(shareCodeFrom('hello'), null);
});

test('weekday and today helpers', () => {
  assert.equal(weekday('2026-12-14'), 0); // Monday
  assert.equal(weekday('2026-12-20'), 6); // Sunday
  assert.equal(today(new Date(2026, 11, 18, 23, 30)), '2026-12-18');
});
