import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY,
  createStore,
  exportData,
  mergeItems,
  migrate,
  normalizeItem,
  validateImport,
} from '../app/store.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    data,
  };
}

test('normalizes and cleans an item', () => {
  const { item } = normalizeItem({
    id: 'ok_id-1',
    name: '  Gym  ',
    category: 'Nonsense',
    date: '2027-01-31',
    repeat: { unit: 'month', interval: '1' },
    autoRenew: true,
    cost: '19.999',
    currency: 'eur',
    remindBefore: [7, '30', 7, -1, 999, 'x'],
    notes: 42,
  });
  assert.equal(item.id, 'ok_id-1');
  assert.equal(item.name, 'Gym');
  assert.equal(item.category, 'Other');
  assert.deepEqual(item.repeat, { unit: 'month', interval: 1 });
  assert.equal(item.autoRenew, true);
  assert.equal(item.cost, 20);
  assert.equal(item.currency, 'EUR');
  assert.deepEqual(item.remindBefore, [30, 7]);
  assert.equal(item.notes, '');
  assert.equal(item.anchorDay, 31);
});

test('rejects items without a name or a real date', () => {
  assert.equal(normalizeItem({ date: '2027-01-01' }).error, 'missing name');
  assert.match(normalizeItem({ name: 'A', date: '2027-02-30' }).error, /valid date/);
  assert.equal(normalizeItem(null).error, 'not an object');
});

test('one-time items cannot auto-renew; unsafe ids are replaced', () => {
  const { item } = normalizeItem({ id: '<script>', name: 'A', date: '2027-01-01', autoRenew: true });
  assert.equal(item.autoRenew, false);
  assert.notEqual(item.id, '<script>');
  assert.match(item.id, /^[A-Za-z0-9_-]+$/);
});

test('import accepts our export format and bare arrays, and reports bad rows', () => {
  const good = { id: 'a', name: 'A', date: '2027-01-01' };
  const r1 = validateImport({ app: 'renewly', version: 1, items: [good, { name: 'bad' }] });
  assert.equal(r1.items.length, 1);
  assert.equal(r1.errors.length, 1);
  assert.match(r1.errors[0], /^Item 2:/);
  assert.equal(validateImport([good]).items.length, 1);
  const r3 = validateImport({ hello: 'world' });
  assert.equal(r3.items.length, 0);
  assert.equal(r3.errors.length, 1);
});

test('merge by id: adds new, updates newer, keeps local newer', () => {
  const base = { name: 'A', date: '2027-01-01', category: 'Other' };
  const existing = [
    normalizeItem({ ...base, id: 'a', updatedAt: 100 }).item,
    normalizeItem({ ...base, id: 'b', updatedAt: 500 }).item,
    normalizeItem({ ...base, id: 'c', updatedAt: 100 }).item,
  ];
  const incoming = [
    normalizeItem({ ...base, id: 'a', name: 'A2', updatedAt: 200 }).item,
    normalizeItem({ ...base, id: 'b', name: 'B-old', updatedAt: 100 }).item,
    normalizeItem({ ...base, id: 'c', updatedAt: 999 }).item,
    normalizeItem({ ...base, id: 'd', updatedAt: 1 }).item,
  ];
  const r = mergeItems(existing, incoming);
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  assert.equal(r.unchanged, 2);
  assert.equal(r.items.length, 4);
  assert.equal(r.items.find((i) => i.id === 'a').name, 'A2');
  assert.equal(r.items.find((i) => i.id === 'b').name, 'A');
});

test('export → import round trip', () => {
  const items = [normalizeItem({ id: 'a', name: 'A', date: '2027-01-01', cost: 5, currency: 'INR' }).item];
  const json = exportData(items, new Date(Date.UTC(2026, 11, 20)));
  const parsed = JSON.parse(json);
  assert.equal(parsed.app, 'renewly');
  assert.equal(parsed.exportedAt, '2026-12-20T00:00:00.000Z');
  assert.deepEqual(validateImport(parsed).items, items);
});

test('store reads, writes and survives corrupt data', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  assert.deepEqual(store.read(), { version: 1, items: [], meta: {} });
  const item = normalizeItem({ id: 'a', name: 'A', date: '2027-01-01' }).item;
  store.write({ items: [item], meta: { lastNotified: { a: '2026-12-20' } } });
  const back = store.read();
  assert.deepEqual(back.items, [item]);
  assert.deepEqual(back.meta, { lastNotified: { a: '2026-12-20' } });

  storage.setItem(STORAGE_KEY, '{not json');
  assert.deepEqual(createStore(storage).read().items, []);
});

test('migration hook upgrades a bare array', () => {
  const m = migrate([{ id: 'a', name: 'A', date: '2027-01-01' }]);
  assert.equal(m.version, 1);
  assert.equal(m.items.length, 1);
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify([{ id: 'a', name: 'A', date: '2027-01-01' }]) });
  assert.equal(createStore(storage).read().items.length, 1);
});

test('an anchor day that does not fit the date is reset to the date', () => {
  const anchor = (date, anchorDay) => normalizeItem({ name: 'A', date, anchorDay }).item.anchorDay;
  assert.equal(anchor('2027-02-28', 31), 31); // clamped month end keeps its anchor
  assert.equal(anchor('2027-04-30', 31), 31);
  assert.equal(anchor('2027-03-31', 5), 31); // would move the 31st to the 5th
  assert.equal(anchor('2027-03-15', 31), 15); // not a month end
  assert.equal(anchor('2027-02-28', 40), 28);
  assert.equal(anchor('2027-01-10', undefined), 10);
});
