// Saving and loading. Everything stays in this browser's localStorage; nothing is sent anywhere.
// Storage is injectable so tests can use a plain object instead of localStorage.
import { daysInMonth, isValidDate, parts } from './dates.js';
import { CATEGORIES, MAX_REMINDER_DAYS } from './items.js';

export const STORAGE_KEY = 'renewly:v1';
/** Saved data that could not be read in full is copied here before anything is saved over it. */
export const UNREADABLE_KEY = 'renewly:v1:unreadable';
export const DATA_VERSION = 1;

/** Older data shapes are upgraded here, one version at a time. */
const MIGRATIONS = {
  // 0 → 1: a bare array of items, or an object without a version (never shipped, kept as the example of a migration step).
  0: (data) => ({ version: 1, items: Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [], meta: {} }),
};

export function migrate(data) {
  let current = data;
  let version = Array.isArray(current) ? 0 : Number(current?.version ?? 0);
  while (version < DATA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) break;
    current = step(current);
    version = Number(current.version);
  }
  return current;
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Cleans one item from any source (form, storage, backup file).
 * Returns { item } or { error } with a short reason.
 */
export function normalizeItem(raw, { defaultCurrency = 'USD' } = {}) {
  if (!raw || typeof raw !== 'object') return { error: 'not an object' };
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : '';
  if (!name) return { error: 'missing name' };
  if (!isValidDate(raw.date)) return { error: `"${name}" has no valid date` };

  let repeat = { unit: 'none', interval: 0 };
  if (raw.repeat && (raw.repeat.unit === 'month' || raw.repeat.unit === 'year')) {
    const max = raw.repeat.unit === 'month' ? 120 : 50;
    const interval = Math.round(Number(raw.repeat.interval));
    if (Number.isFinite(interval) && interval >= 1 && interval <= max) {
      repeat = { unit: raw.repeat.unit, interval };
    }
  }

  let cost = null;
  if (raw.cost !== null && raw.cost !== undefined && raw.cost !== '') {
    const n = Number(raw.cost);
    const rounded = Math.round(n * 100) / 100; // Infinity for huge numbers such as 1e308
    if (Number.isFinite(rounded) && n >= 0) cost = rounded;
  }

  const currency =
    typeof raw.currency === 'string' && /^[A-Za-z]{3}$/.test(raw.currency.trim())
      ? raw.currency.trim().toUpperCase()
      : defaultCurrency;

  const reminders = Array.isArray(raw.remindBefore) ? raw.remindBefore : [];
  const remindBefore = [
    ...new Set(
      reminders
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 0 && n <= MAX_REMINDER_DAYS),
    ),
  ].sort((a, b) => b - a);

  // The anchor is the date's own day, or a later day when the date was clamped to a month's end (Jan 31 → Feb 28).
  const anchor = Math.round(Number(raw.anchorDay));
  const p = parts(raw.date);
  const atMonthEnd = p.d === daysInMonth(p.y, p.m);
  const anchorDay = anchor === p.d || (atMonthEnd && anchor > p.d && anchor <= 31) ? anchor : p.d;

  const now = Date.now();
  return {
    item: {
      id: typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : newId(),
      name,
      category: CATEGORIES.includes(raw.category) ? raw.category : 'Other',
      date: raw.date,
      anchorDay,
      repeat,
      autoRenew: repeat.unit !== 'none' && raw.autoRenew === true,
      cost,
      currency,
      remindBefore,
      notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 2000) : '',
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : now,
      updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
    },
  };
}

/** Reads a backup file's parsed JSON. Accepts our export format or a bare array of items. */
export function validateImport(data, options) {
  let list = null;
  if (Array.isArray(data)) list = data;
  else if (data && typeof data === 'object' && Array.isArray(data.items)) list = data.items;
  if (!list) return { items: [], errors: ['This file is not a Renewly backup.'] };
  const items = [];
  const errors = [];
  list.forEach((raw, i) => {
    const { item, error } = normalizeItem(raw, options);
    if (item) items.push(item);
    else errors.push(`Item ${i + 1}: ${error}`);
  });
  return { items, errors };
}

function sameContent(a, b) {
  const strip = ({ createdAt, updatedAt, ...rest }) => JSON.stringify(rest);
  return strip(a) === strip(b);
}

/**
 * Merges imported items into existing ones by id.
 * A matching id is replaced only when the imported copy is at least as new.
 */
export function mergeItems(existing, incoming) {
  const byId = new Map(existing.map((i) => [i.id, i]));
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const item of incoming) {
    const current = byId.get(item.id);
    if (!current) {
      byId.set(item.id, item);
      added += 1;
    } else if (sameContent(current, item) || (item.updatedAt || 0) < (current.updatedAt || 0)) {
      unchanged += 1;
    } else {
      byId.set(item.id, item);
      updated += 1;
    }
  }
  return { items: [...byId.values()], added, updated, unchanged };
}

export function exportData(items, now = new Date()) {
  return JSON.stringify(
    { app: 'renewly', version: DATA_VERSION, exportedAt: now.toISOString(), items },
    null,
    2,
  );
}

const hasItems = (d) => Array.isArray(d) || (!!d && typeof d === 'object' && Array.isArray(d.items));

/**
 * Wraps a Storage-like object ({ getItem, setItem, removeItem }).
 * read() keeps a copy of saved data it cannot read in full (bad JSON, the wrong shape, items it has to drop,
 * or a newer version) under UNREADABLE_KEY and marks the result `unreadable`, so the next save loses nothing.
 * If there is no room for the copy, it is held in memory and write() refuses to save until release().
 */
export function createStore(storage = globalThis.localStorage, options = {}) {
  let pending = null; // unreadable data that could not be copied to storage

  function keepUnreadable(text) {
    try {
      if (storage.getItem(UNREADABLE_KEY) !== text) storage.setItem(UNREADABLE_KEY, text);
      pending = null;
    } catch {
      pending = text;
    }
  }

  function read() {
    const empty = { version: DATA_VERSION, items: [], meta: {} };
    let text = null;
    try {
      text = storage?.getItem(STORAGE_KEY) ?? null;
    } catch {
      return empty;
    }
    if (!text) return empty;
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    if (hasItems(data)) data = migrate(data);
    if (!hasItems(data)) {
      keepUnreadable(text);
      return { ...empty, unreadable: true };
    }
    const { items, errors } = validateImport(data, options);
    const meta = data.meta && typeof data.meta === 'object' ? data.meta : {};
    const result = { version: DATA_VERSION, items, meta };
    if (errors.length || Number(data.version) > DATA_VERSION) {
      keepUnreadable(text);
      result.unreadable = true;
    }
    return result;
  }

  function write(state) {
    if (pending !== null) throw new Error('Unreadable saved data has not been kept yet');
    storage?.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: DATA_VERSION, items: state.items, meta: state.meta || {} }),
    );
  }

  /** The kept copy of unreadable data (from storage, or from memory when storage had no room), or null. */
  function unreadableCopy() {
    try {
      return storage?.getItem(UNREADABLE_KEY) ?? pending;
    } catch {
      return pending;
    }
  }

  /** Saving is allowed again once the user has the copy (for example, downloaded). */
  function release() {
    pending = null;
  }

  const canSave = () => pending === null;

  function discardUnreadable() {
    pending = null;
    try {
      storage?.removeItem?.(UNREADABLE_KEY);
    } catch {
      /* nothing to remove */
    }
  }

  return { read, write, canSave, unreadableCopy, keepUnreadable, release, discardUnreadable };
}
