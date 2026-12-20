import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactCountdown, dateAtX, ringFraction, ringTone, timelineLayout } from '../app/view.js';

test('compact countdown picks days, months or years', () => {
  assert.deepEqual(compactCountdown(0), { num: 'Today', unit: '' });
  assert.deepEqual(compactCountdown(1), { num: '1', unit: 'day' });
  assert.deepEqual(compactCountdown(12), { num: '12', unit: 'days' });
  assert.deepEqual(compactCountdown(-3), { num: '3', unit: 'days late' });
  assert.deepEqual(compactCountdown(-1), { num: '1', unit: 'day late' });
  assert.deepEqual(compactCountdown(99), { num: '99', unit: 'days' });
  assert.deepEqual(compactCountdown(100), { num: '3', unit: 'months' });
  assert.deepEqual(compactCountdown(365), { num: '12', unit: 'months' });
  assert.deepEqual(compactCountdown(3652), { num: '10', unit: 'years' });
  assert.deepEqual(compactCountdown(-800), { num: '2', unit: 'years late' });
});

test('ring is full far away, empties inside the window, full again when overdue', () => {
  assert.equal(ringFraction(400, 90), 1);
  assert.equal(ringFraction(90, 90), 1);
  assert.equal(ringFraction(45, 90), 0.5);
  assert.equal(ringFraction(0, 90), 0);
  assert.equal(ringFraction(-2, 90), 1);
  assert.equal(ringFraction(5, 0), 1);
  assert.equal(ringTone('overdue'), 'danger');
  assert.equal(ringTone('soon'), 'warn');
  assert.equal(ringTone('later'), 'ok');
});

test('timeline covers 12 months from the start of this month', () => {
  const L = timelineLayout([], '2026-12-20');
  assert.equal(L.start, '2026-12-01');
  assert.equal(L.end, '2027-12-01');
  assert.equal(L.months.length, 12);
  assert.deepEqual(
    L.months.map((m) => m.month),
    [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  );
  assert.equal(L.months[0].x, L.x0);
  assert.equal(L.months[1].x - L.months[0].x, 31 * L.pxPerDay);
  assert.equal(L.width, L.x0 + 365 * L.pxPerDay + 96);
  assert.equal(L.todayX, L.x0 + 19 * L.pxPerDay + 3);
});

test('timeline puts overdue, in-range and later items in the right zones', () => {
  const L = timelineLayout(
    [
      { id: 'a', date: '2026-12-10', days: -10 },
      { id: 'b', date: '2027-01-05', days: 16 },
      { id: 'c', date: '2036-12-20', days: 3653 },
    ],
    '2026-12-20',
  );
  const z = Object.fromEntries(L.bubbles.map((b) => [b.id, b]));
  assert.equal(z.a.zone, 'overdue');
  assert.equal(z.b.zone, 'range');
  assert.equal(z.c.zone, 'later');
  assert.ok(z.a.x < L.x0);
  assert.ok(z.c.x > L.x0 + L.rangeWidth);
  assert.equal(z.b.x, L.x0 + 35 * L.pxPerDay + 3);
});

test('bubbles close together go to separate lanes', () => {
  const entries = [
    { id: '1', date: '2027-03-01', days: 71 },
    { id: '2', date: '2027-03-02', days: 72 },
    { id: '3', date: '2027-03-03', days: 73 },
    { id: '4', date: '2027-06-01', days: 163 },
  ];
  const L = timelineLayout(entries, '2026-12-20');
  const lanes = Object.fromEntries(L.bubbles.map((b) => [b.id, b.lane]));
  assert.equal(new Set([lanes['1'], lanes['2'], lanes['3']]).size, 3);
  assert.equal(lanes['4'], 0);
  assert.equal(L.lanes, 3);
});

test('lanes are capped and reuse the emptiest lane', () => {
  const entries = Array.from({ length: 7 }, (_, i) => ({ id: String(i), date: '2027-02-01', days: 43 }));
  const L = timelineLayout(entries, '2026-12-20', { maxLanes: 4 });
  assert.equal(L.lanes, 4);
  assert.ok(L.bubbles.every((b) => b.lane >= 0 && b.lane < 4));
});

test('dateAtX maps positions back to dates', () => {
  const L = timelineLayout([], '2026-12-20');
  assert.equal(dateAtX(L, L.x0), '2026-12-01');
  assert.equal(dateAtX(L, L.x0 + 31 * L.pxPerDay), '2027-01-01');
  assert.equal(dateAtX(L, -50), '2026-12-01');
  assert.equal(dateAtX(L, 99999), '2027-11-30');
});
