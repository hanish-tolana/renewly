import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanRates,
  convert,
  findDuplicates,
  monthlySchedule,
  nameSimilarity,
  priceChanges,
  savings,
  spendSummary,
  spendingReport,
  trialsEnding,
  upcomingCharges,
  yearlyShare,
} from '../app/money.js';
import { cancelItem, reactivateItem, recordPrice, rollForward } from '../app/items.js';

const TODAY = '2026-12-20';
const M = { unit: 'month', interval: 1 };
const Y = { unit: 'year', interval: 1 };

function item(over) {
  return {
    id: over.id || over.name || 'x',
    name: 'Thing',
    category: 'Subscription',
    date: '2027-01-05',
    anchorDay: 5,
    repeat: M,
    autoRenew: true,
    cost: 10,
    currency: 'USD',
    remindBefore: [3],
    notes: '',
    status: 'active',
    cancelledOn: null,
    trial: false,
    url: '',
    split: 1,
    merchant: '',
    history: [],
    charges: [],
    docs: [],
    ...over,
  };
}

test('your share divides the cost between the people sharing it', () => {
  assert.equal(yearlyShare(item({ cost: 12, split: 4 })), 36);
  assert.equal(yearlyShare(item({ cost: 120, repeat: Y, split: 2 })), 60);
  assert.equal(yearlyShare(item({ repeat: { unit: 'none', interval: 0 } })), 0);
});

test('spend summary totals active recurring items by category and converts with the rates it has', () => {
  const items = [
    item({ name: 'Stream', cost: 15 }),
    item({ name: 'Music', cost: 10, split: 2 }),
    item({ name: 'Gym', category: 'Membership', cost: 480, repeat: Y }),
    item({ name: 'Cloud', cost: 9, currency: 'EUR' }),
    item({ name: 'Old', cost: 99, status: 'cancelled' }),
    item({ name: 'Passport', repeat: { unit: 'none', interval: 0 }, cost: 150 }),
  ];
  const month = spendSummary(items, { per: 'month', home: 'USD' });
  assert.equal(month.count, 4);
  assert.deepEqual(month.byCurrency, { USD: 60, EUR: 9 });
  assert.equal(month.total, 60);
  assert.equal(month.complete, false);
  assert.deepEqual(month.missing, ['EUR']);
  assert.equal(month.categories[0].category, 'Membership');
  assert.equal(month.categories[0].total, 40);
  assert.equal(month.shared, true);

  const withRate = spendSummary(items, { per: 'year', home: 'USD', rates: { EUR: 1.1 } });
  assert.equal(withRate.complete, true);
  assert.equal(withRate.total, 720 + 118.8);
  assert.equal(withRate.fullPrice, 780 + 118.8);
});

test('rates are cleaned and the home currency never gets one', () => {
  assert.deepEqual(cleanRates({ eur: '1.1', USD: 2, GBP: -1, XX: 1, JPY: 'abc' }, 'USD'), { EUR: 1.1 });
  assert.equal(convert(10, 'EUR', 'USD', { EUR: 1.1 }), 11);
  assert.equal(convert(10, 'EUR', 'USD', {}), null);
});

test('cancelling keeps the cost for the savings view and reactivating brings the next date forward', () => {
  const cancelled = cancelItem(item({ name: 'Box', cost: 20, date: '2026-11-05' }), TODAY);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.autoRenew, false);
  const s = savings([cancelled, item({ name: 'Keep' })], { home: 'USD' });
  assert.equal(s.count, 1);
  assert.equal(s.total, 240);
  const back = reactivateItem(cancelled, TODAY);
  assert.equal(back.status, 'active');
  assert.equal(back.date, '2027-01-05');
  assert.equal(spendSummary([cancelled]).count, 0);
});

test('price history records changes only, and price changes are reported with the percentage', () => {
  let a = recordPrice(item({ name: 'Stream', cost: 9.99 }), '2026-01-10');
  assert.equal(a.history.length, 1);
  a = recordPrice(a, '2026-03-10');
  assert.equal(a.history.length, 1);
  a = recordPrice({ ...a, cost: 12.99 }, '2026-09-10');
  assert.equal(a.history.length, 2);
  const [change] = priceChanges([a, item({ name: 'Flat' })]);
  assert.equal(change.item.name, 'Stream');
  assert.equal(change.from, 9.99);
  assert.equal(change.to, 12.99);
  assert.equal(change.pct, 30);
  assert.equal(change.up, true);
});

test('upcoming charges list what renews by itself in the window, trials excluded from the total', () => {
  const items = [
    item({ name: 'Soon', date: '2026-12-28', anchorDay: 28, cost: 5 }),
    item({ name: 'Trial', date: '2027-01-02', anchorDay: 2, cost: 20, trial: true }),
    item({ name: 'By hand', date: '2026-12-22', anchorDay: 22, autoRenew: false }),
    item({ name: 'Far', date: '2027-03-01', anchorDay: 1 }),
    item({ name: 'Weekly-ish', date: '2026-12-21', anchorDay: 21, cost: 1, repeat: M }),
  ];
  const u = upcomingCharges(items, TODAY, 30);
  assert.deepEqual(
    u.list.map((c) => [c.item.name, c.date, c.trial]),
    [
      ['Weekly-ish', '2026-12-21', false],
      ['Soon', '2026-12-28', false],
      ['Trial', '2027-01-02', true],
    ],
  );
  assert.equal(u.count, 2);
  assert.equal(u.total, 6);
});

test('a trial that ended becomes a paid item when the list rolls forward', () => {
  const t = item({ name: 'Trial', date: '2026-12-10', anchorDay: 10, cost: 8, trial: true });
  const rolled = rollForward([t], TODAY);
  assert.equal(rolled.changed, true);
  assert.equal(rolled.items[0].trial, false);
  assert.equal(rolled.items[0].date, '2027-01-10');
  assert.equal(trialsEnding([item({ name: 'T2', date: '2027-01-01', trial: true })], TODAY, 30).length, 1);
});

test('monthly schedule counts every occurrence in each calendar month, one-time costs included', () => {
  const items = [
    item({ name: 'Monthly', cost: 10, date: '2026-12-25', anchorDay: 25 }),
    item({ name: 'Yearly', cost: 120, repeat: Y, date: '2027-03-14', anchorDay: 14, autoRenew: false }),
    item({ name: 'Fee', cost: 50, repeat: { unit: 'none', interval: 0 }, date: '2027-02-01' }),
    item({ name: 'Gone', cost: 99, status: 'cancelled' }),
  ];
  const s = monthlySchedule(items, TODAY, 12);
  assert.equal(s.length, 12);
  assert.equal(s[0].month, '2026-12');
  assert.equal(s[0].total, 10);
  assert.equal(s[2].month, '2027-02');
  assert.equal(s[2].total, 60);
  assert.equal(s[3].total, 130);
  assert.equal(s[3].fraction, 1);
  assert.equal(s[11].total, 10);
});

test('duplicates are found by merchant or by name', () => {
  const items = [
    item({ name: 'Netflix', merchant: 'netflix' }),
    item({ name: 'Netflix Premium', merchant: 'netflix' }),
    item({ name: 'Gym', category: 'Membership' }),
    item({ name: 'The Gym', category: 'Membership' }),
    item({ name: 'Water', category: 'Home & utilities' }),
  ];
  const d = findDuplicates(items);
  assert.equal(d.length, 2);
  assert.equal(d[0].reason, 'same charge on your statement');
  assert.equal(d[1].a.name, 'Gym');
  assert.ok(nameSimilarity('Spotify Family', 'Spotify') >= 0.99);
  assert.equal(nameSimilarity('Car insurance', 'Health insurance'), 0);
});

test('the spending report is a CSV with the item rows and the totals', () => {
  const csv = spendingReport([item({ name: 'A, "quoted"', cost: 10 }), item({ name: 'B', cost: 99, status: 'cancelled', cancelledOn: '2026-10-01' })], TODAY, { home: 'USD' });
  const lines = csv.split('\r\n');
  assert.equal(lines[0].split(',')[0], 'Name');
  assert.ok(lines[1].startsWith('B,'), 'the biggest yearly amount first');
  assert.ok(lines[2].startsWith('"A, ""quoted"""'));
  assert.ok(csv.includes('Yearly total of your shares,USD,120.00'));
  assert.ok(csv.includes('Saved per year by cancelling,USD,1188.00'));
  assert.ok(csv.includes('2027-06,10.00,1'));
});
