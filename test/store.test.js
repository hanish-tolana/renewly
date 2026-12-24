import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OLD_STORAGE_KEY,
  OLD_UNREADABLE_KEY,
  STORAGE_KEY,
  UNREADABLE_KEY,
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
  const r1 = validateImport({ app: 'cadentia', version: 1, items: [good, { name: 'bad' }] });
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
  assert.equal(parsed.app, 'cadentia');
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

test('huge costs that round to Infinity are dropped', () => {
  assert.equal(normalizeItem({ name: 'A', date: '2027-01-01', cost: 1e308 }).item.cost, null);
  assert.equal(normalizeItem({ name: 'A', date: '2027-01-01', cost: -0.001 }).item.cost, null);
  assert.equal(normalizeItem({ name: 'A', date: '2027-01-01', cost: 1e12 }).item.cost, 1e12);
});

test('an object without a version keeps its items when migrated', () => {
  assert.equal(migrate({ items: [{ id: 'a', name: 'A', date: '2027-01-01' }] }).items.length, 1);
});

function fullStorage(initial = {}) {
  // Like localStorage with no room left: every new value is refused.
  const s = memoryStorage(initial);
  s.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  return s;
}

test('unreadable saved data is copied before anything can save over it', () => {
  const good = { id: 'a', name: 'A', date: '2027-01-01' };
  for (const text of ['{not json', '42', '"text"', 'null', '{"version":1,"items":"oops"}', '{"items":{}}']) {
    const storage = memoryStorage({ [STORAGE_KEY]: text });
    storage.removeItem = (k) => delete storage.data[k];
    const store = createStore(storage);
    const back = store.read();
    assert.equal(back.unreadable, true, text);
    assert.deepEqual(back.items, []);
    assert.equal(storage.data[UNREADABLE_KEY], text);
    store.write({ items: [normalizeItem(good).item], meta: {} });
    assert.equal(storage.data[UNREADABLE_KEY], text, 'the copy survives the next save');
    assert.equal(store.unreadableCopy(), text);
    store.discardUnreadable();
    assert.equal(store.unreadableCopy(), null);
  }
});

test('items that fail to load, or data from a newer version, are also kept', () => {
  const good = { id: 'a', name: 'A', date: '2027-01-01' };
  const partial = JSON.stringify({ version: 1, items: [good, { id: 'b', name: 'B', date: '2027-02-30' }], meta: {} });
  const s1 = memoryStorage({ [STORAGE_KEY]: partial });
  const r1 = createStore(s1).read();
  assert.equal(r1.items.length, 1);
  assert.equal(r1.unreadable, true);
  assert.equal(s1.data[UNREADABLE_KEY], partial);

  const newer = JSON.stringify({ version: 2, items: [good], meta: {} });
  const s2 = memoryStorage({ [STORAGE_KEY]: newer });
  assert.equal(createStore(s2).read().unreadable, true);
  assert.equal(s2.data[UNREADABLE_KEY], newer);

  const fine = JSON.stringify({ version: 1, items: [good], meta: {} });
  const s3 = memoryStorage({ [STORAGE_KEY]: fine, [UNREADABLE_KEY]: 'an older copy' });
  const store3 = createStore(s3);
  assert.equal(store3.read().unreadable, undefined);
  assert.equal(store3.unreadableCopy(), 'an older copy', 'an earlier copy stays until it is deleted');
});

test('with no room for the copy, saving is refused until the copy is released', () => {
  const storage = fullStorage({ [STORAGE_KEY]: '{broken' });
  const store = createStore(storage);
  assert.equal(store.read().unreadable, true);
  assert.equal(store.unreadableCopy(), '{broken');
  assert.throws(() => store.write({ items: [], meta: {} }), /not been kept/);
  assert.equal(storage.data[STORAGE_KEY], '{broken');
  store.release();
  assert.throws(() => store.write({ items: [], meta: {} }), /Quota/); // now only the full storage refuses
});

test('new fields are cleaned: status, trial, link, split, merchant, history, charges, documents', () => {
  const { item } = normalizeItem({
    name: 'Stream',
    date: '2027-01-05',
    repeat: { unit: 'month', interval: 1 },
    autoRenew: true,
    cost: 12,
    currency: 'usd',
    status: 'cancelled',
    cancelledOn: '2026-12-01',
    trial: true,
    url: 'netflix.com/account',
    split: '3',
    merchant: ' Netflix COM ',
    history: [{ date: '2026-02-01', cost: 15, currency: 'USD' }, { date: 'nope', cost: 1, currency: 'USD' }, { date: '2026-01-01', cost: '9.99', currency: 'usd', source: 'statement' }],
    charges: [{ date: '2026-02-01', amount: 15, currency: 'USD' }, { date: '2026-02-01', amount: 15, currency: 'USD' }, { date: '2026-03-01', amount: -1 }],
    docs: [{ id: 'doc-1', name: 'passport.pdf', type: 'application/pdf', size: 1234, addedAt: 5 }, { id: 'bad id!', name: 'x' }, { id: 'doc-2', name: '' }],
  });
  assert.equal(item.status, 'cancelled');
  assert.equal(item.cancelledOn, '2026-12-01');
  assert.equal(item.autoRenew, false, 'a cancelled item never renews by itself');
  assert.equal(item.trial, false, 'a cancelled item is not a trial');
  assert.equal(item.url, 'https://netflix.com/account');
  assert.equal(item.split, 3);
  assert.equal(item.merchant, 'netflix com');
  assert.deepEqual(
    item.history.map((p) => [p.date, p.cost, p.source]),
    [
      ['2026-01-01', 9.99, 'statement'],
      ['2026-02-01', 15, 'edit'],
    ],
  );
  assert.equal(item.charges.length, 1);
  assert.deepEqual(item.docs, [{ id: 'doc-1', name: 'passport.pdf', type: 'application/pdf', size: 1234, addedAt: 5 }]);

  const plain = normalizeItem({ name: 'A', date: '2027-01-01', url: 'javascript:alert(1)', split: 99, trial: true, status: 'weird' }).item;
  assert.equal(plain.url, '');
  assert.equal(plain.split, 1);
  assert.equal(plain.trial, false, 'a one-time item cannot be a trial');
  assert.equal(plain.status, 'active');
  assert.equal(plain.cancelledOn, null);
});

test('a backup can carry the document vault, cleaned', () => {
  const v = validateImport({ items: [], vault: { salt: 'AAAAAAAAAAAAAAAAAAAAAA==', check: 'AAAA.BBBB', files: [{ id: 'f1', iv: 'AAAA', data: 'QUJD' }, { id: 'bad', iv: 'not base64!', data: 'QUJD' }] } });
  assert.equal(v.vault.files.length, 1);
  assert.equal(validateImport({ items: [], vault: { salt: 'x' } }).vault, null);
  assert.equal(validateImport({ items: [] }).vault, null);
  assert.ok(JSON.parse(exportData([], new Date(), { salt: 'a', check: 'b', files: [] })).vault);
});

// --- the list from when the app was called Renewly

function movable(initial, { full = false } = {}) {
  const s = memoryStorage(initial);
  const set = s.setItem;
  s.setItem = (k, v) => {
    if (full) throw new Error('QuotaExceededError');
    set(k, v);
  };
  s.removeItem = (k) => delete s.data[k];
  return s;
}
const saved = (items, meta = {}) => JSON.stringify({ version: 1, items, meta });
const thing = (id, more = {}) => ({ id, name: `Item ${id}`, date: '2027-01-01', updatedAt: 100, createdAt: 1, ...more });
const start = (storage) => {
  const store = createStore(storage);
  const { items, meta } = store.read();
  return { store, moved: store.bringOver({ items, meta }) };
};

test('a Renewly list moves in once, with its settings', () => {
  const storage = movable({ [OLD_STORAGE_KEY]: saved([thing('a'), thing('b')], { currency: 'EUR', vault: { salt: 's', check: 'c' } }) });
  const { store, moved } = start(storage);
  assert.equal(moved.added, 2);
  assert.equal(moved.saved, true);
  assert.equal(moved.unreadable, false);
  assert.ok(!(OLD_STORAGE_KEY in storage.data), 'the old entry is gone once the new one is saved');
  const now = store.read();
  assert.deepEqual(now.items.map((i) => i.id), ['a', 'b']);
  assert.deepEqual(now.meta, { currency: 'EUR', vault: { salt: 's', check: 'c' } });
  store.write({ items: [now.items[0]], meta: now.meta });
  assert.equal(start(storage).moved, null, 'a deleted item does not come back');
});

test('nothing to move: nothing happens', () => {
  const storage = movable({ [STORAGE_KEY]: saved([thing('a')]) });
  const before = { ...storage.data };
  assert.equal(start(storage).moved, null);
  assert.deepEqual(storage.data, before);
  assert.equal(createStore(null).bringOver({ items: [], meta: {} }), null);
});

test('moving joins a list already started, whose settings and newer items win', () => {
  const storage = movable({
    [STORAGE_KEY]: saved([thing('a', { name: 'Newer', updatedAt: 900 }), thing('c')], { currency: 'USD', vault: { salt: 'mine', check: 'x' } }),
    [OLD_STORAGE_KEY]: saved([thing('a', { name: 'Older' }), thing('b')], { currency: 'EUR', home: 'EUR', vault: { salt: 'old', check: 'y' } }),
  });
  const { store, moved } = start(storage);
  assert.equal(moved.added, 1);
  const { items, meta } = store.read();
  assert.deepEqual(items.map((i) => i.name), ['Newer', 'Item c', 'Item b']);
  assert.equal(meta.currency, 'USD');
  assert.equal(meta.home, 'EUR');
  assert.equal(meta.vault.salt, 'mine');
  assert.equal(meta.otherVault.salt, 'old', 'the settings of a second vault are kept');
});

test('with no room to save, the old list is shown and stays where it is', () => {
  const text = saved([thing('a')]);
  const storage = movable({ [OLD_STORAGE_KEY]: text }, { full: true });
  const { moved } = start(storage);
  assert.equal(moved.saved, false);
  assert.equal(moved.state.items.length, 1);
  assert.deepEqual(storage.data, { [OLD_STORAGE_KEY]: text });
});

test('an old list that is damaged is kept as a copy, never lost', () => {
  const broken = movable({ [OLD_STORAGE_KEY]: '{broken' });
  assert.equal(start(broken).moved.unreadable, true);
  assert.deepEqual(broken.data, { [UNREADABLE_KEY]: '{broken' });

  const text = saved([thing('a'), { name: 'no date' }]);
  const partly = movable({ [OLD_STORAGE_KEY]: text });
  const { moved } = start(partly);
  assert.equal(moved.added, 1);
  assert.equal(moved.unreadable, true);
  assert.equal(partly.data[UNREADABLE_KEY], text);
  assert.ok(!(OLD_STORAGE_KEY in partly.data));

  // The place for a copy is taken: the old list waits until the user has dealt with that one.
  const taken = movable({ [UNREADABLE_KEY]: 'first', [OLD_STORAGE_KEY]: text });
  const later = start(taken);
  assert.equal(later.moved, null);
  assert.equal(taken.data[OLD_STORAGE_KEY], text);
  assert.equal(taken.data[UNREADABLE_KEY], 'first');
  later.store.discardUnreadable();
  assert.equal(start(taken).moved.added, 1);
});

test('the copy of unreadable data from Renewly moves too', () => {
  const storage = movable({ [OLD_STORAGE_KEY]: saved([thing('a')]), [OLD_UNREADABLE_KEY]: 'old copy' });
  const { moved } = start(storage);
  assert.equal(moved.added, 1);
  assert.equal(moved.unreadable, true);
  assert.equal(storage.data[UNREADABLE_KEY], 'old copy');
  assert.ok(!(OLD_UNREADABLE_KEY in storage.data));
});
