import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  copyDraft,
  currencyForLocale,
  dueCount,
  dueForNotification,
  itemStatus,
  markRenewed,
  matchesFilter,
  optionToRepeat,
  repeatToOption,
  rollForward,
  sortByUrgency,
  summarize,
  templateDraft,
  yearlyCost,
  yearlyCostByCurrency,
} from '../app/items.js';

const TODAY = '2026-12-20';

function item(over) {
  return {
    id: over.id || 'x',
    name: 'Thing',
    category: 'Other',
    date: '2027-01-01',
    anchorDay: Number((over.date || '2027-01-01').slice(8)),
    repeat: { unit: 'none', interval: 0 },
    autoRenew: false,
    cost: null,
    currency: 'USD',
    remindBefore: [30, 7],
    notes: '',
    ...over,
  };
}

test('yearly cost is normalised by period', () => {
  assert.equal(yearlyCost(item({ cost: 10, repeat: { unit: 'month', interval: 1 } })), 120);
  assert.equal(yearlyCost(item({ cost: 30, repeat: { unit: 'month', interval: 3 } })), 120);
  assert.equal(yearlyCost(item({ cost: 60, repeat: { unit: 'month', interval: 6 } })), 120);
  assert.equal(yearlyCost(item({ cost: 99, repeat: { unit: 'year', interval: 1 } })), 99);
  assert.equal(yearlyCost(item({ cost: 100, repeat: { unit: 'year', interval: 2 } })), 50);
  assert.equal(yearlyCost(item({ cost: 50, repeat: { unit: 'none', interval: 0 } })), 0);
  assert.equal(yearlyCost(item({ cost: null, repeat: { unit: 'month', interval: 1 } })), 0);
});

test('yearly totals are grouped by currency', () => {
  const totals = yearlyCostByCurrency([
    item({ id: 'a', cost: 9.99, repeat: { unit: 'month', interval: 1 }, currency: 'USD' }),
    item({ id: 'b', cost: 20, repeat: { unit: 'year', interval: 1 }, currency: 'USD' }),
    item({ id: 'c', cost: 499, repeat: { unit: 'year', interval: 1 }, currency: 'INR' }),
  ]);
  assert.deepEqual(totals, { USD: 139.88, INR: 499 });
});

test('status: overdue, due soon inside the largest reminder window, later', () => {
  assert.equal(itemStatus(item({ date: '2026-12-10' }), TODAY).state, 'overdue');
  assert.equal(itemStatus(item({ date: '2027-01-15' }), TODAY).state, 'soon');
  assert.equal(itemStatus(item({ date: '2027-03-01' }), TODAY).state, 'later');
  assert.equal(itemStatus(item({ date: '2027-03-01', remindBefore: [90] }), TODAY).state, 'soon');
  assert.equal(itemStatus(item({ date: TODAY }), TODAY).days, 0);
});

test('auto-renewing items never show as overdue', () => {
  const sub = item({ date: '2026-03-05', anchorDay: 5, repeat: { unit: 'month', interval: 1 }, autoRenew: true });
  const st = itemStatus(sub, TODAY);
  assert.equal(st.date, '2027-01-05');
  assert.equal(st.state, 'soon');
  const manual = { ...sub, autoRenew: false };
  assert.equal(itemStatus(manual, TODAY).state, 'overdue');
});

test('roll forward updates stored dates of auto-renewing items only', () => {
  const { items, changed } = rollForward(
    [
      item({ id: 'a', date: '2026-03-05', anchorDay: 5, repeat: { unit: 'month', interval: 1 }, autoRenew: true }),
      item({ id: 'b', date: '2026-03-05', repeat: { unit: 'month', interval: 1 } }),
    ],
    TODAY,
  );
  assert.equal(changed, true);
  assert.equal(items[0].date, '2027-01-05');
  assert.equal(items[1].date, '2026-03-05');
});

test('mark renewed moves recurring items one period and keeps month-end anchors', () => {
  const r = markRenewed(item({ date: '2027-01-31', anchorDay: 31, repeat: { unit: 'month', interval: 1 } }), TODAY);
  assert.equal(r.date, '2027-02-28');
  const r2 = markRenewed(r, TODAY);
  assert.equal(r2.date, '2027-03-31');
  const yearly = markRenewed(item({ date: '2026-11-01', repeat: { unit: 'year', interval: 1 } }), TODAY);
  assert.equal(yearly.date, '2027-11-01');
});

test('mark renewed on a one-time item needs a new date', () => {
  assert.throws(() => markRenewed(item({}), TODAY));
  const r = markRenewed(item({}), TODAY, '2037-01-01');
  assert.equal(r.date, '2037-01-01');
  assert.equal(r.anchorDay, 1);
});

test('sorting puts overdue first, then soonest', () => {
  const sorted = sortByUrgency(
    [
      item({ id: 'later', name: 'Later', date: '2027-06-01' }),
      item({ id: 'soon', name: 'Soon', date: '2027-01-02' }),
      item({ id: 'over', name: 'Over', date: '2026-11-01' }),
      item({ id: 'sooner', name: 'Sooner', date: '2026-12-22' }),
    ],
    TODAY,
  ).map((x) => x.item.id);
  assert.deepEqual(sorted, ['over', 'sooner', 'soon', 'later']);
});

test('summary tiles', () => {
  const s = summarize(
    [
      item({ id: 'a', date: '2026-11-01' }),
      item({ id: 'b', date: '2027-01-10' }),
      item({ id: 'c', date: '2027-08-10', cost: 5, repeat: { unit: 'month', interval: 1 } }),
    ],
    TODAY,
  );
  assert.deepEqual(s, { overdue: 1, next30: 1, total: 3, yearly: { USD: 60 } });
});

test('notifications fire once per item per day, only inside a reminder window', () => {
  const items = [item({ id: 'a', date: '2027-01-05' }), item({ id: 'b', date: '2027-09-05' })];
  assert.deepEqual(dueForNotification(items, TODAY, {}).map((i) => i.id), ['a']);
  assert.deepEqual(dueForNotification(items, TODAY, { a: TODAY }).map((i) => i.id), []);
  assert.deepEqual(dueForNotification(items, TODAY, { a: '2026-12-19' }).map((i) => i.id), ['a']);
});

test('repeat menu round trip', () => {
  assert.deepEqual(optionToRepeat('month-3'), { unit: 'month', interval: 3 });
  assert.deepEqual(optionToRepeat('custom-years', '5'), { unit: 'year', interval: 5 });
  assert.deepEqual(optionToRepeat('custom-months', 'abc'), { unit: 'month', interval: 1 });
  assert.deepEqual(repeatToOption({ unit: 'month', interval: 6 }), { value: 'month-6', interval: 6 });
  assert.deepEqual(repeatToOption({ unit: 'month', interval: 2 }), { value: 'custom-months', interval: 2 });
  assert.deepEqual(repeatToOption({ unit: 'none', interval: 0 }), { value: 'none', interval: 1 });
});

test('templates prefill a sensible draft', () => {
  const d = templateDraft('passport', TODAY);
  assert.equal(d.name, 'Passport');
  assert.equal(d.date, '2036-12-20');
  assert.equal(templateDraft('streaming', TODAY).autoRenew, true);
  assert.equal(templateDraft('nope', TODAY), null);
});

test('search and category filter', () => {
  const i = item({ name: 'Car insurance', category: 'Insurance', notes: 'Policy 123' });
  assert.equal(matchesFilter(i, 'car', 'all'), true);
  assert.equal(matchesFilter(i, 'policy', ''), true);
  assert.equal(matchesFilter(i, 'car', 'Vehicle'), false);
  assert.equal(matchesFilter(i, '', 'Insurance'), true);
});

test('currency guess from locale', () => {
  assert.equal(currencyForLocale('en-IN'), 'INR');
  assert.equal(currencyForLocale('de-DE'), 'EUR');
  assert.equal(currencyForLocale('en-GB'), 'GBP');
  assert.equal(currencyForLocale('en'), 'USD');
  assert.equal(currencyForLocale('ja'), 'JPY');
});

test('mark renewed on an item more than a period late lands after today', () => {
  const late = item({ date: '2026-09-15', anchorDay: 15, repeat: { unit: 'month', interval: 1 } });
  const r = markRenewed(late, TODAY);
  assert.equal(r.date, '2027-01-15');
  assert.equal(itemStatus(r, TODAY).state, 'soon');
  // renewed exactly one period late, on the next due date: not due again today
  const r2 = markRenewed(item({ date: '2026-11-20', anchorDay: 20, repeat: { unit: 'month', interval: 1 } }), TODAY);
  assert.equal(r2.date, '2027-01-20');
  // month-end anchor is kept
  const r3 = markRenewed(item({ date: '2026-06-30', anchorDay: 31, repeat: { unit: 'month', interval: 1 } }), TODAY);
  assert.equal(r3.date, '2026-12-31');
});

test('items with no reminders never notify', () => {
  const quiet = item({ id: 'q', date: '2026-12-22', remindBefore: [] });
  assert.deepEqual(dueForNotification([quiet], TODAY, {}), []);
});

test('notifications come most urgent first, so a capped list keeps the overdue ones', () => {
  const items = [
    item({ id: 'later', date: '2027-01-15' }),
    item({ id: 'soon', date: '2026-12-22' }),
    item({ id: 'over', date: '2026-12-01' }),
  ];
  assert.deepEqual(dueForNotification(items, TODAY, {}).map((i) => i.id), ['over', 'soon', 'later']);
});

test('the icon badge counts what is overdue or inside its reminder window', () => {
  const items = [
    item({ id: 'late', date: '2026-12-01' }),
    item({ id: 'soon', date: '2027-01-10' }),
    item({ id: 'far', date: '2027-06-01' }),
    item({ id: 'gone', date: '2026-12-21', status: 'cancelled' }),
  ];
  assert.equal(dueCount(items, TODAY), 2);
  assert.equal(dueCount([], TODAY), 0);
});

test('a duplicate starts fresh and shares nothing with the original', () => {
  const a = item({ id: 'a', name: 'Stream', cost: 9, repeat: { unit: 'month', interval: 1 }, history: [{ date: TODAY, cost: 8 }], docs: [{ id: 'd' }] });
  const b = copyDraft(a);
  assert.equal(b.name, 'Stream (copy)');
  for (const k of ['id', 'history', 'docs', 'charges', 'status']) assert.equal(k in b, false, k);
  b.remindBefore.push(1);
  b.repeat.interval = 9;
  assert.deepEqual(a.remindBefore, [30, 7]);
  assert.equal(a.repeat.interval, 1);
});
